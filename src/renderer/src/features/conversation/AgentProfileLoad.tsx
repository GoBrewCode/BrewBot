import type { UpdateAgentInput } from "@brewbot/contracts/ipc";
import { Input, Upload } from "@brewbot/ui";
import { findModelOption } from "@brewbot/ui/components/provider-accounts";
import { SettingsLinkRow } from "@brewbot/ui/components/SettingsPanel";
import { type AgentProfileChange, AgentProfileDialog } from "@brewbot/ui/features/agents/AgentProfileDialog";
import type { AgentInstructionsFileCalls } from "@brewbot/ui/features/conversation/AgentInstructionsView";
import type {
  AgentRuntimeSettings,
  AgentSettingsPanelProps,
} from "@brewbot/ui/features/conversation/AgentSettingsPanel";
import { useText } from "@brewbot/ui/text";
import { createSignal } from "solid-js";
import { actionToast } from "../../app/action-toast";
import { resolveAgentProfileModel } from "../agents/agent-profile-model";
import { agentProfileNotes } from "../agents/agent-profile-notes";

const TEXT_FIELDS = ["name", "title", "description"] as const;
type ProfileField = (typeof TEXT_FIELDS)[number] | "instructions" | "model";

interface ProfilePreview {
  agentId: string;
  agentName: string;
  fileName: string;
  changes: AgentProfileChange<ProfileField>[];
  model: AgentRuntimeSettings | undefined;
  notes: string[];
}

export function AgentProfileLoad(
  props: Pick<
    AgentSettingsPanelProps,
    "agent" | "runtimeSettings" | "modelOptions" | "agentStatus" | "onUpdateAgent" | "onUpdateRuntimeSettings"
  > & { instructions: Pick<AgentInstructionsFileCalls, "read" | "save"> },
) {
  const { t, format, errorMessage } = useText();
  const [preview, setPreview] = createSignal<ProfilePreview | null>(null);
  const [open, setOpen] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);
  let input: HTMLInputElement | undefined;

  function modelText(settings: AgentRuntimeSettings): string {
    const option = findModelOption(props.modelOptions, props.agentStatus.providers, settings.provider, settings.model);
    return t("agent.profile.modelEffort", {
      model: option?.name ?? settings.model,
      effort: settings.reasoningEffort,
    });
  }

  async function load(element: HTMLInputElement): Promise<void> {
    const file = element.files?.[0];
    element.value = "";
    if (!file) return;
    const agentId = props.agent.id;
    try {
      const { readAgentProfileFile } = await import("../agents/agent-profile-file");
      const profile = await readAgentProfileFile(file);
      const instructions = await props.instructions.read(agentId);
      const { agent, runtimeSettings } = props;
      if (agent.id !== agentId) return;
      const model = resolveAgentProfileModel(profile, runtimeSettings, props.modelOptions, props.agentStatus);
      const values: [ProfileField, string, string, string | undefined][] = [
        ["name", t("agentSettings.name"), agent.name, profile.name],
        ["title", t("agentSettings.agentTitle"), agent.title, profile.title],
        ["description", t("agentSettings.description"), agent.description, profile.description],
        ["instructions", t("agentSettings.instructions"), instructions.text, profile.instructions],
        ["model", t("agent.profile.model"), modelText(runtimeSettings), model.choice && modelText(model.choice)],
      ];
      setPreview({
        agentId,
        agentName: agent.name,
        fileName: file.name,
        changes: values.flatMap(([field, label, before, after]) =>
          after === undefined || after === before.trim() ? [] : [{ field, label, before, after, selected: true }],
        ),
        model: model.choice,
        notes: agentProfileNotes(profile, model.problem, { t, format }),
      });
      setError(null);
      setOpen(true);
    } catch (failure) {
      actionToast.error(errorMessage(failure, t("agent.profile.loadFailed")));
    }
  }

  async function apply(): Promise<void> {
    const shown = preview();
    if (!shown) return;
    const selected = shown.changes.filter((change) => change.selected);
    if (selected.length === 0) {
      setError(t("agent.profile.selectField"));
      return;
    }
    setError(null);
    const saved = new Set<ProfileField>();
    try {
      const instructions = selected.find((change) => change.field === "instructions");
      if (instructions) {
        await props.instructions.save(shown.agentId, instructions.after, instructions.before);
        saved.add("instructions");
      }
      const updates: Omit<UpdateAgentInput, "agentId"> = {};
      for (const field of TEXT_FIELDS) {
        const change = selected.find((candidate) => candidate.field === field);
        if (change) updates[field] = change.after;
      }
      if (Object.keys(updates).length > 0) {
        await props.onUpdateAgent(shown.agentId, updates);
        for (const field of TEXT_FIELDS) if (updates[field] !== undefined) saved.add(field);
      }
      if (shown.model && selected.some((change) => change.field === "model")) {
        if (!(await props.onUpdateRuntimeSettings(shown.agentId, shown.model, shown.model)))
          throw new Error(t("agent.profile.applyFailed"));
      }
      setOpen(false);
    } catch (failure) {
      setPreview({ ...shown, changes: shown.changes.filter((change) => !saved.has(change.field)) });
      setError(errorMessage(failure, t("agent.profile.applyFailed")));
    }
  }

  return (
    <>
      <SettingsLinkRow
        icon={<Upload aria-hidden="true" />}
        label={t("agent.profile.load")}
        onClick={() => input?.click()}
      />
      <Input
        ref={(element) => (input = element)}
        hidden
        type="file"
        aria-label={t("agent.profile.chooseFile")}
        accept=".md,.markdown"
        onChange={(event) => void load(event.currentTarget)}
      />
      <AgentProfileDialog
        open={open()}
        agentName={preview()?.agentName ?? ""}
        fileName={preview()?.fileName ?? ""}
        changes={preview()?.changes ?? []}
        notes={preview()?.notes ?? []}
        error={error()}
        onSelect={(field, selected) =>
          setPreview(
            (current) =>
              current && {
                ...current,
                changes: current.changes.map((change) => (change.field === field ? { ...change, selected } : change)),
              },
          )
        }
        onCancel={() => setOpen(false)}
        onApply={apply}
      />
    </>
  );
}
