import {
  type AgentModelId,
  type AgentProviderId,
  type AgentProviderRef,
  type AgentReasoningEffort,
  type AgentStatus,
  type ClientAgentModelOption,
  isKnownAgentProvider,
  isReasoningEffort,
} from "@brewbot/contracts/ipc";

interface AgentProfileModelChoice {
  provider: AgentProviderId;
  model: AgentModelId;
  reasoningEffort: AgentReasoningEffort;
}

export type AgentProfileModelProblem = "model-unknown" | "provider-not-connected" | "effort-unsupported";

export interface AgentProfileModelResult {
  choice?: AgentProfileModelChoice;
  problem?: AgentProfileModelProblem;
}

type KnownOption = Omit<ClientAgentModelOption, "provider"> & { provider: AgentProviderId };

const ALIAS_PROVIDER: AgentProviderId = "claude";
const ALIASES = ["opus", "sonnet", "haiku", "fable"];

export function resolveAgentProfileModel(
  profile: { model?: string | undefined; provider?: string | undefined; effort?: string | undefined },
  current: { provider: AgentProviderRef; model: AgentModelId; reasoningEffort?: AgentReasoningEffort | undefined },
  modelOptions: readonly ClientAgentModelOption[],
  status: AgentStatus | null | undefined,
): AgentProfileModelResult {
  const options = modelOptions.filter(
    (option): option is KnownOption =>
      isKnownAgentProvider(option.provider) &&
      (option.listing !== "kept" ||
        (sameText(option.provider, current.provider) && sameText(option.id, current.model))),
  );
  const model = profile.model?.trim() || undefined;
  const provider = profile.provider?.trim() || undefined;
  const effortText = profile.effort?.trim() || undefined;
  if (model === undefined || sameText(model, "inherit")) {
    if (provider !== undefined && !sameText(provider, current.provider)) return { problem: "model-unknown" };
    if (effortText === undefined) return {};
    const target = options.find(
      (option) => sameText(option.provider, current.provider) && sameText(option.id, current.model),
    );
    if (!target) return { problem: "model-unknown" };
    return finish(target, effortText, current);
  }
  const alias = ALIASES.find((name) => name === model.toLowerCase());
  const exact = options.filter(
    (option) => sameText(option.id, model) && (provider === undefined || sameText(option.provider, provider)),
  );
  const found = best(exact, (a, b) => rank(a, current, status) - rank(b, current, status));
  const target = found ?? (alias === undefined ? undefined : aliasTarget(options, alias, provider, current, status));
  if (!target) {
    const named = provider ?? (alias === undefined ? undefined : ALIAS_PROVIDER);
    const row = named === undefined ? undefined : statusRow(status, named);
    return { problem: row && !connected(row) ? "provider-not-connected" : "model-unknown" };
  }
  if (!connected(statusRow(status, target.provider))) return { problem: "provider-not-connected" };
  return finish(target, effortText, current);
}

function aliasTarget(
  options: readonly KnownOption[],
  alias: string,
  provider: string | undefined,
  current: { provider: AgentProviderRef },
  status: AgentStatus | null | undefined,
): KnownOption | undefined {
  const pool = options.filter(
    (option) =>
      sameText(option.provider, provider ?? ALIAS_PROVIDER) &&
      option.id.split(/[^a-z0-9]+/iu).some((part) => part.toLowerCase() === alias),
  );
  return best(pool, (a, b) => {
    const byVersion = compareVersions(versionOf(b.id), versionOf(a.id));
    return byVersion !== 0 ? byVersion : rank(a, current, status) - rank(b, current, status);
  });
}

function finish(
  target: KnownOption,
  effortText: string | undefined,
  current: { provider: AgentProviderRef; model: AgentModelId; reasoningEffort?: AgentReasoningEffort | undefined },
): AgentProfileModelResult {
  const supported = target.supportedReasoningEfforts;
  const currentEffort = current.reasoningEffort;
  const requested = effortText === undefined ? undefined : isReasoningEffort(effortText) ? effortText : undefined;
  let reasoningEffort: AgentReasoningEffort;
  let problem: AgentProfileModelProblem | undefined;
  if (requested !== undefined && supported.includes(requested)) reasoningEffort = requested;
  else if (currentEffort !== undefined && supported.includes(currentEffort)) reasoningEffort = currentEffort;
  else reasoningEffort = target.defaultReasoningEffort;
  if (effortText !== undefined && reasoningEffort !== requested) problem = "effort-unsupported";
  const choice: AgentProfileModelChoice = { provider: target.provider, model: target.id, reasoningEffort };
  const result: AgentProfileModelResult = {};
  if (!sameChoice(choice, current)) result.choice = choice;
  if (problem !== undefined) result.problem = problem;
  return result;
}

function sameChoice(
  choice: AgentProfileModelChoice,
  current: { provider: AgentProviderRef; model: AgentModelId; reasoningEffort?: AgentReasoningEffort | undefined },
): boolean {
  return (
    choice.provider === current.provider &&
    choice.model === current.model &&
    choice.reasoningEffort === current.reasoningEffort
  );
}

function rank(
  option: KnownOption,
  current: { provider: AgentProviderRef },
  status: AgentStatus | null | undefined,
): number {
  return (
    (connected(statusRow(status, option.provider)) ? 0 : 2) + (sameText(option.provider, current.provider) ? 0 : 1)
  );
}

function statusRow(status: AgentStatus | null | undefined, provider: string) {
  return status?.providers?.find((row) => sameText(row.id, provider));
}

function connected(row: { off?: boolean; state: string } | undefined): boolean {
  return row !== undefined && row.off !== true && row.state === "available";
}

function best<T>(items: readonly T[], compare: (a: T, b: T) => number): T | undefined {
  let winner: T | undefined;
  for (const item of items) if (winner === undefined || compare(item, winner) < 0) winner = item;
  return winner;
}

function versionOf(id: string): number[] {
  return id
    .split(/[^a-z0-9]+/iu)
    .filter((part) => /^\d+$/u.test(part) && part.length !== 8)
    .map(Number);
}

function compareVersions(a: readonly number[], b: readonly number[]): number {
  for (let index = 0; index < Math.max(a.length, b.length); index += 1) {
    const left = a[index] ?? -1;
    const right = b[index] ?? -1;
    if (left !== right) return left - right;
  }
  return 0;
}

function sameText(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase();
}
