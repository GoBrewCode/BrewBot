import type { AgentModelId, AgentProviderId, SlpcRole, SlpcTeamDefaults } from "@brewbot/contracts/ipc";

export interface SlpcTeamModelChoice {
  readonly provider: AgentProviderId;
  readonly id: AgentModelId;
}

export interface SlpcTeamDefaultsInput {
  readonly signedIn: readonly AgentProviderId[];
  readonly preferred: AgentProviderId | null;
  readonly models: readonly SlpcTeamModelChoice[];
  readonly providerDefaultModel: (provider: AgentProviderId) => AgentModelId;
}

const CLAUDE_FAMILY = /^claude-(opus|haiku)-(\d+)(?:-(\d+))?(?:-\d{8})?$/u;

function version(id: string, family: "opus" | "haiku"): [number, number] | null {
  const match = CLAUDE_FAMILY.exec(id);
  if (!match || match[1] !== family) return null;
  return [Number(match[2]), Number(match[3] ?? 0)];
}

export function newestClaudeModel(
  models: readonly SlpcTeamModelChoice[],
  family: "opus" | "haiku",
): AgentModelId | null {
  let best: { id: AgentModelId; at: [number, number] } | null = null;
  for (const model of models) {
    if (model.provider !== "claude") continue;
    const at = version(model.id, family);
    if (!at) continue;
    if (!best || at[0] > best.at[0] || (at[0] === best.at[0] && at[1] > best.at[1])) best = { id: model.id, at };
  }
  return best?.id ?? null;
}

const ROLE_FAMILY: Record<SlpcRole, "opus" | "haiku"> = {
  supervisor: "opus",
  lead: "opus",
  peer: "haiku",
  qc: "haiku",
};

export function slpcTeamDefaults(input: SlpcTeamDefaultsInput): SlpcTeamDefaults {
  const provider =
    input.preferred !== null && input.signedIn.includes(input.preferred)
      ? input.preferred
      : (input.signedIn[0] ?? null);
  if (provider === null) return { provider: null, seats: null };
  const modelFor = (role: SlpcRole): AgentModelId => {
    if (provider === "claude") {
      const newest = newestClaudeModel(input.models, ROLE_FAMILY[role]);
      if (newest) return newest;
    }
    return input.providerDefaultModel(provider);
  };
  return {
    provider,
    seats: {
      supervisor: { provider, model: modelFor("supervisor") },
      lead: { provider, model: modelFor("lead") },
      peer: { provider, model: modelFor("peer") },
      qc: { provider, model: modelFor("qc") },
    },
  };
}
