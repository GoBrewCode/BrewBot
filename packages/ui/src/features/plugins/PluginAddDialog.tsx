import type { PluginPreview, PluginUnsupportedPart } from "@brewbot/contracts/ipc";
import { Alert, AlertDescription, Button, Checkbox, Dialog, IconButton, Input, X } from "@brewbot/ui";
import { useText } from "@brewbot/ui/text";
import { createMemo, createSignal, For, Show } from "solid-js";
import { UNSUPPORTED_PART_KEYS } from "./plugin-model";

export interface PluginLibraryChoice {
  pluginId: string;
  name: string;
  version: string;
  installed: boolean;
}

export interface PluginAddDialogProps {
  preview: PluginPreview | null;
  pending: boolean;
  error: string | null;
  onSubmit: (skillPaths: string[]) => void;
  onCancel: () => void;
  library?: readonly PluginLibraryChoice[];
  onChooseFolder?: () => void;
  onPreviewLink?: (link: string) => void;
  onInstallLibrary?: (pluginId: string) => void;
  onBack?: () => void;
}

export function PluginAddDialog(props: PluginAddDialogProps) {
  const { t, sourceText } = useText();
  const partList = (parts: readonly PluginUnsupportedPart[]) =>
    parts.map((part) => t(UNSUPPORTED_PART_KEYS[part])).join(", ");
  const [link, setLink] = createSignal("");
  const usable = () =>
    props.preview ? props.preview.skills.filter((skill) => skill.problem === null).map((skill) => skill.path) : [];
  const [chosen, setChosen] = createSignal<string[] | null>(null);
  const selected = createMemo(() => chosen() ?? usable());
  const toggle = (path: string, checked: boolean) =>
    setChosen((current) => {
      const base = current ?? usable();
      return checked ? [...new Set([...base, path])] : base.filter((item) => item !== path);
    });
  return (
    <Dialog.Root open onOpenChange={(open) => !open && !props.pending && props.onCancel()}>
      <Dialog.Portal>
        <Dialog.Overlay class="ui-confirm-dialog-overlay">
          <Dialog.Content class="plugin-dialog">
            <header class="plugin-dialog-header">
              <Dialog.Title>{t("plugin.add.title")}</Dialog.Title>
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
                <div class="plugin-add-source">
                  <Dialog.Description class="plugin-dialog-description">
                    {t("plugin.add.sourceDescription")}
                  </Dialog.Description>
                  <div class="plugin-add-link">
                    <Input
                      type="url"
                      aria-label={t("plugin.add.link")}
                      placeholder={t("plugin.add.linkPlaceholder")}
                      value={link()}
                      disabled={props.pending}
                      onValueChange={setLink}
                    />
                    <Button
                      disabled={props.pending || link().trim() === ""}
                      onClick={() => props.onPreviewLink?.(link().trim())}
                    >
                      {t("plugin.add.fromLink")}
                    </Button>
                  </div>
                  <Button variant="outline" disabled={props.pending} onClick={() => props.onChooseFolder?.()}>
                    {t("plugin.add.chooseFolder")}
                  </Button>
                  <Show when={(props.library ?? []).length > 0}>
                    <fieldset class="plugin-add-library">
                      <legend>{t("plugin.add.fromLibrary")}</legend>
                      <For each={props.library}>
                        {(plugin) => (
                          <Button
                            variant="ghost"
                            disabled={props.pending || plugin.installed}
                            onClick={() => props.onInstallLibrary?.(plugin.pluginId)}
                          >
                            <span>{plugin.name}</span>
                            <small>
                              {plugin.installed
                                ? t("plugin.add.installed")
                                : t("plugin.detail.version", { version: plugin.version })}
                            </small>
                          </Button>
                        )}
                      </For>
                    </fieldset>
                  </Show>
                  <p class="plugin-dialog-hint">{t("plugin.add.trust")}</p>
                </div>
              }
            >
              {(preview) => (
                <>
                  <Dialog.Description class="plugin-dialog-description">
                    {t("plugin.add.description")}
                  </Dialog.Description>
                  <dl class="plugin-preview-meta">
                    <dt>{t("plugin.detail.source")}</dt>
                    <dd>
                      <code>{preview().sourcePath}</code>
                    </dd>
                    <dt>{preview().name}</dt>
                    <dd>{t("plugin.detail.version", { version: preview().version })}</dd>
                  </dl>
                  <Show when={preview().description}>
                    <p class="plugin-dialog-description">{preview().description}</p>
                  </Show>
                  <Show
                    when={preview().skills.length > 0}
                    fallback={<p class="plugin-dialog-hint">{t("plugin.add.noSkill")}</p>}
                  >
                    <fieldset class="plugin-skill-picker">
                      <legend>{t("plugin.add.skills")}</legend>
                      <For each={preview().skills}>
                        {(skill, index) => (
                          <div class="plugin-skill-item">
                            <label
                              for={`plugin-skill-${index()}`}
                              class={
                                skill.problem !== null
                                  ? "plugin-skill-choice plugin-skill-choice-broken"
                                  : "plugin-skill-choice"
                              }
                            >
                              <Checkbox
                                id={`plugin-skill-${index()}`}
                                disabled={skill.problem !== null || props.pending}
                                checked={skill.problem === null && selected().includes(skill.path)}
                                onChange={(event) => toggle(skill.path, event.currentTarget.checked)}
                              />
                              <span class="plugin-skill-choice-copy">
                                <strong>{skill.name}</strong>
                                <small>{skill.problem !== null ? sourceText(skill.problem) : skill.description}</small>
                                <Show when={skill.scripts.length > 0}>
                                  <small class="plugin-skill-scripts" role="note">
                                    {t("plugin.add.scripts", { count: skill.scripts.length })}
                                  </small>
                                </Show>
                              </span>
                            </label>
                            <details class="plugin-skill-files">
                              <summary>{t("plugin.add.fileCount", { count: skill.files.length })}</summary>
                              <p>{t("plugin.add.fileNames")}</p>
                              <ul>
                                <For each={skill.files}>
                                  {(file) => (
                                    <li>
                                      <code>{file}</code>
                                    </li>
                                  )}
                                </For>
                              </ul>
                            </details>
                          </div>
                        )}
                      </For>
                    </fieldset>
                  </Show>
                  <Show when={preview().unsupported.length > 0}>
                    <p class="plugin-dialog-hint" role="note">
                      {t("plugin.add.unsupported", { parts: partList(preview().unsupported) })}
                    </p>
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
              <Show when={props.preview !== null && props.onBack}>
                <Button variant="outline" disabled={props.pending} onClick={() => props.onBack?.()}>
                  {t("common.back")}
                </Button>
              </Show>
              <Button variant="outline" disabled={props.pending} onClick={() => props.onCancel()}>
                {t("common.cancel")}
              </Button>
              <Show when={props.preview !== null}>
                <Button disabled={props.pending || selected().length === 0} onClick={() => props.onSubmit(selected())}>
                  {props.pending ? t("plugin.add.submitting") : t("plugin.add.submit")}
                </Button>
              </Show>
              <Show when={props.preview !== null && selected().length === 0}>
                <p class="plugin-dialog-hint">{t("plugin.add.needSkill")}</p>
              </Show>
            </footer>
          </Dialog.Content>
        </Dialog.Overlay>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
