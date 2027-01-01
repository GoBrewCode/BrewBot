import type { ProjectSummary } from "@brewbot/contracts/ipc";
import { For, Show } from "solid-js";
import { Button } from "../../../button";
import { Dialog } from "../../../complex";
import type { AgentProfile } from "../../../data";
import { useText } from "../../../text";

export interface ProjectPickerDialogProps {
  agent: AgentProfile;
  projects: readonly ProjectSummary[];
  busy: boolean;
  error?: string | undefined;
  onPick: (channelId: string) => void;
  onClose: () => void;
}

export function ProjectPickerDialog(props: ProjectPickerDialogProps) {
  const { t } = useText();
  return (
    <Dialog.Root
      open={true}
      onOpenChange={(open) => {
        if (!open && !props.busy) props.onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay>
          <Dialog.Content class="factory-dialog" as="section" aria-busy={props.busy ? "true" : undefined}>
            <header class="factory-dialog-head">
              <Dialog.Title class="factory-dialog-title">
                {t("factoryProjects.picker.title", { name: props.agent.name })}
              </Dialog.Title>
              <Dialog.Description class="factory-dialog-description">
                {t("factoryProjects.picker.description")}
              </Dialog.Description>
            </header>
            <div class="factory-picker-list">
              <Show when={props.projects.length > 0} fallback={<p>{t("factoryProjects.picker.empty")}</p>}>
                <For each={props.projects}>
                  {(project) => (
                    <Button
                      variant="outline"
                      size="sm"
                      class="factory-picker-option"
                      disabled={props.busy}
                      onClick={() => props.onPick(project.channelId)}
                    >
                      {project.name}
                    </Button>
                  )}
                </For>
              </Show>
            </div>
            <Show when={props.error}>
              {(message) => (
                <p class="factory-dialog-error" role="alert">
                  {message()}
                </p>
              )}
            </Show>
            <footer class="factory-dialog-actions">
              <Button variant="outline" disabled={props.busy} onClick={() => props.onClose()}>
                {t("factoryProjects.cancel")}
              </Button>
            </footer>
          </Dialog.Content>
        </Dialog.Overlay>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
