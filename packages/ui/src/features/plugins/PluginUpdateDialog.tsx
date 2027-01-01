import type { PluginUnsupportedPart, PluginUpdatePreview } from "@brewbot/contracts/ipc";
import { Alert, AlertDescription, Button, Dialog, IconButton, X } from "@brewbot/ui";
import { useText } from "@brewbot/ui/text";
import { For, Show } from "solid-js";
import { UNSUPPORTED_PART_KEYS } from "./plugin-model";

export interface PluginUpdateChannel {
  id: string;
  name: string;
}

export interface PluginUpdateDialogProps {
  preview: PluginUpdatePreview | null;
  channels: readonly PluginUpdateChannel[];
  pending: boolean;
  error: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}

const short = (commit: string | null): string => commit?.slice(0, 7) ?? "--";

export function PluginUpdateDialog(props: PluginUpdateDialogProps) {
  const { t } = useText();
  const partList = (parts: readonly PluginUnsupportedPart[]) =>
    parts.map((part) => t(UNSUPPORTED_PART_KEYS[part])).join(", ");
  const channelName = (id: string) => props.channels.find((channel) => channel.id === id)?.name ?? id;
  const changed = (preview: PluginUpdatePreview) =>
    preview.added.length + preview.removed.length + preview.changed.length + preview.scripts.length > 0;
  return (
    <Dialog.Root open onOpenChange={(open) => !open && !props.pending && props.onCancel()}>
      <Dialog.Portal>
        <Dialog.Overlay class="ui-confirm-dialog-overlay">
          <Dialog.Content class="plugin-dialog">
            <header class="plugin-dialog-header">
              <Dialog.Title>
                {props.preview ? t("plugin.update.title", { name: props.preview.name }) : t("plugin.update.loading")}
              </Dialog.Title>
              <IconButton
                label={t("common.close")}
                variant="ghost"
                disabled={props.pending}
                onClick={() => props.onCancel()}
              >
                <X />
              </IconButton>
            </header>
            <Show
              when={props.preview}
              fallback={
                <Dialog.Description class="plugin-dialog-description">{t("plugin.update.loading")}</Dialog.Description>
              }
            >
              {(preview) => (
                <>
                  <Show
                    when={preview().draftId !== null}
                    fallback={
                      <Dialog.Description class="plugin-dialog-description">
                        {t("plugin.update.latest", { name: preview().name })}
                      </Dialog.Description>
                    }
                  >
                    <Dialog.Description class="plugin-dialog-description">
                      {t("plugin.update.description")}
                    </Dialog.Description>
                    <dl class="plugin-preview-meta">
                      <dt>{t("plugin.detail.source")}</dt>
                      <dd>
                        <code>{preview().sourcePath}</code>
                      </dd>
                      <dt>{t("plugin.update.versionLabel")}</dt>
                      <dd>{t("plugin.update.version", { from: preview().version, to: preview().nextVersion })}</dd>
                      <Show when={preview().commit !== null || preview().nextCommit !== null}>
                        <dt>{t("plugin.update.commitLabel")}</dt>
                        <dd>
                          <code>
                            {t("plugin.update.commit", {
                              from: short(preview().commit),
                              to: short(preview().nextCommit),
                            })}
                          </code>
                        </dd>
                      </Show>
                    </dl>
                    <Show when={changed(preview())} fallback={<p>{t("plugin.update.noSkillChange")}</p>}>
                      <Show when={preview().added.length > 0}>
                        <p>{t("plugin.update.added", { skills: preview().added.join(", ") })}</p>
                      </Show>
                      <Show when={preview().removed.length > 0}>
                        <p>{t("plugin.update.removed", { skills: preview().removed.join(", ") })}</p>
                      </Show>
                      <Show when={preview().changed.length > 0}>
                        <p>{t("plugin.update.changed", { skills: preview().changed.join(", ") })}</p>
                      </Show>
                      <Show when={preview().scripts.length > 0}>
                        <p role="note">{t("plugin.update.scripts", { files: preview().scripts.join(", ") })}</p>
                      </Show>
                    </Show>
                    <Show when={preview().unsupported.length > 0}>
                      <p class="plugin-dialog-hint" role="note">
                        {t("plugin.add.unsupported", { parts: partList(preview().unsupported) })}
                      </p>
                    </Show>
                    <p class="plugin-affected-label">{t("plugin.affected.label")}</p>
                    <Show
                      when={preview().groups.length > 0 || preview().bots.length > 0}
                      fallback={<p>{t("plugin.affected.none")}</p>}
                    >
                      <Show when={preview().groups.length > 0}>
                        <ul class="plugin-affected">
                          <For each={preview().groups}>{(id) => <li>{channelName(id)}</li>}</For>
                        </ul>
                      </Show>
                      <Show when={preview().bots.length > 0}>
                        <p>{t("plugin.update.botsAffected", { count: preview().bots.length })}</p>
                      </Show>
                    </Show>
                  </Show>
                </>
              )}
            </Show>
            <Show when={props.error}>
              {(message) => (
                <Alert tone="danger" role="alert">
                  <AlertDescription>{message()}</AlertDescription>
                </Alert>
              )}
            </Show>
            <footer class="plugin-dialog-footer">
              <Button variant="outline" disabled={props.pending} onClick={() => props.onCancel()}>
                {props.preview?.draftId === null ? t("common.close") : t("common.cancel")}
              </Button>
              <Show when={props.preview?.draftId}>
                <Button disabled={props.pending} onClick={() => props.onConfirm()}>
                  {props.pending ? t("plugin.add.submitting") : t("plugin.update.confirm")}
                </Button>
              </Show>
            </footer>
          </Dialog.Content>
        </Dialog.Overlay>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
