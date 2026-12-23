import { Checkbox, ConfirmDialog, FileText } from "@brewbot/ui";
import { createUniqueId, For, Show } from "solid-js";
import { useText } from "../../text";

export interface AgentProfileChange<Field extends string = string> {
  field: Field;
  label: string;
  before: string;
  after: string;
  selected: boolean;
}

export function AgentProfileDialog<Field extends string>(props: {
  open: boolean;
  agentName: string;
  fileName: string;
  changes: readonly AgentProfileChange<Field>[];
  notes: readonly string[];
  error: string | null;
  onSelect: (field: Field, selected: boolean) => void;
  onCancel: () => void;
  onApply: () => Promise<void>;
}) {
  const { t } = useText();
  const id = createUniqueId();
  const unchanged = () => props.changes.length === 0;
  return (
    <ConfirmDialog
      open={props.open}
      class="agent-profile-dialog"
      tone="default"
      icon={<FileText />}
      initialFocus="cancel"
      hideCancel={unchanged()}
      title={t("agent.profile.preview.title", { name: props.agentName })}
      description={
        unchanged()
          ? t("agent.profile.preview.unchanged", { file: props.fileName })
          : t("agent.profile.preview.description", { file: props.fileName })
      }
      confirmLabel={unchanged() ? t("common.close") : t("agent.profile.preview.apply")}
      error={props.error}
      onCancel={props.onCancel}
      onConfirm={() => (unchanged() ? props.onCancel() : props.onApply())}
    >
      <div class="agent-profile-changes">
        <For each={props.changes} keyed={(change) => change.field}>
          {(change) => (
            <div class="agent-profile-change">
              <label class="agent-profile-change-field" for={`${id}-${change().field}`}>
                <Checkbox
                  id={`${id}-${change().field}`}
                  checked={change().selected}
                  onChange={(event) => props.onSelect(change().field, event.currentTarget.checked)}
                />
                <span>{change().label}</span>
              </label>
              <dl class="agent-profile-change-values">
                <dt>{t("agent.profile.preview.before")}</dt>
                <dd>{change().before || t("agent.profile.preview.empty")}</dd>
                <dt>{t("agent.profile.preview.after")}</dt>
                <dd>{change().after}</dd>
              </dl>
            </div>
          )}
        </For>
        <AgentProfileNotes notes={props.notes} />
      </div>
    </ConfirmDialog>
  );
}

export function AgentProfileNotes(props: { notes: readonly string[] }) {
  return (
    <Show when={props.notes.length > 0}>
      <div class="agent-profile-notes" role="status">
        <For each={props.notes}>{(note) => <p>{note}</p>}</For>
      </div>
    </Show>
  );
}
