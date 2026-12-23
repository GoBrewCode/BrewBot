import type { useText } from "@brewbot/ui/text";
import type { AgentProfileFile } from "./agent-profile-file";
import type { AgentProfileModelProblem } from "./agent-profile-model";

const PROBLEM_NOTE = {
  "model-unknown": "agent.profile.note.modelUnknown",
  "provider-not-connected": "agent.profile.note.providerNotConnected",
} as const satisfies Record<Exclude<AgentProfileModelProblem, "effort-unsupported">, string>;

export function agentProfileNotes(
  profile: AgentProfileFile,
  problem: AgentProfileModelProblem | undefined,
  { t, format }: Pick<ReturnType<typeof useText>, "t" | "format">,
): string[] {
  const notes: string[] = [];
  if (problem === "effort-unsupported")
    notes.push(t("agent.profile.note.effortUnsupported", { effort: profile.effort ?? "" }));
  else if (problem && !profile.model && profile.provider)
    notes.push(t("agent.profile.note.providerWithoutModel", { provider: profile.provider }));
  else if (problem) notes.push(t(PROBLEM_NOTE[problem], { model: profile.model ?? profile.effort ?? "" }));
  if (profile.ignored.length > 0) notes.push(t("agent.profile.note.ignored", { fields: format.list(profile.ignored) }));
  return notes;
}
