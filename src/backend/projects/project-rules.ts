import { INPUT_LIMITS } from "@brewbot/contracts/input-limits";
import { sourceText } from "@brewbot/i18n/source";

export interface ProjectRulesStore {
  instructions(channelId: string): string;
  save(channelId: string, instructions: string): Promise<void>;
}

export async function appendProjectRule(store: ProjectRulesStore, channelId: string, rule: string): Promise<void> {
  const line = rule.replace(/[\r\n]+/g, " ").trim();
  const current = store.instructions(channelId);
  if (current.split(/\r?\n/).includes(line)) return;
  const separator = current === "" || current.endsWith("\n") ? "" : "\n";
  const next = `${current}${separator}${line}`;
  if (next.length > INPUT_LIMITS.agentDescription) throw new Error(sourceText("error.projects.rulesFull"));
  await store.save(channelId, next);
}
