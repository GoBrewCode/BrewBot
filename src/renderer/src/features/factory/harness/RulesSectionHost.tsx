import type { ProjectSummary } from "@brewbot/contracts/ipc";
import { RulesSection, type RulesValue } from "@brewbot/ui/features/factory/harness/RulesSection";
import { currentText } from "@brewbot/ui/text";
import { createSignal } from "solid-js";
import { useChannels } from "../../channels/channels-context";
import { channelDraftOf } from "../../channels/channels-draft";
import { desktopFactoryHost } from "../factory-port";

export interface RulesSectionHostProps {
  serverId: string;
  project: ProjectSummary;
  onOpenTask: (itemId: number) => void;
}

export function RulesSectionHost(props: RulesSectionHostProps) {
  const { errorMessage, t } = currentText();
  const channels = useChannels();
  const factory = desktopFactoryHost();
  const channelId = props.project.channelId;
  const [baseline, setBaseline] = createSignal<RulesValue>({
    rules: channels.state.channels.find((entry) => entry.id === channelId)?.instructions ?? "",
    testCommand: props.project.testCommand,
    doneWhen: props.project.doneWhen,
  });
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal<string | undefined>();
  const [saved, setSaved] = createSignal(false);

  async function save(value: RulesValue): Promise<void> {
    setBusy(true);
    setError(undefined);
    setSaved(false);
    try {
      const channel = channels.state.channels.find((entry) => entry.id === channelId);
      if (!channel) throw new Error(t("factoryPlan.rules.error"));
      const draft = channelDraftOf(channel);
      draft.instructions = value.rules;
      await channels.command({ type: "save", operationId: crypto.randomUUID(), channelId, draft, update: true });
      await factory.update({ channelId, testCommand: value.testCommand, doneWhen: value.doneWhen });
      setBaseline(value);
      setSaved(true);
    } catch (caught) {
      setError(errorMessage(caught, t("factoryPlan.rules.error")));
    } finally {
      setBusy(false);
    }
  }

  return (
    <RulesSection
      projectName={props.project.name}
      value={baseline()}
      busy={busy()}
      error={error()}
      saved={saved()}
      onSave={(value) => void save(value)}
    />
  );
}
