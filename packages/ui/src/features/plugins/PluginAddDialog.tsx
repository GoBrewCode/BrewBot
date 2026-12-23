import type { PluginPreview } from "@brewbot/contracts/ipc";
import { Alert, AlertDescription, Button, Checkbox, Dialog, IconButton, X } from "@brewbot/ui";
import { useText } from "@brewbot/ui/text";
import { createMemo, createSignal, For, Show } from "solid-js";

export interface PluginAddDialogProps {
  preview: PluginPreview;
  pending: boolean;
  error: string | null;
  onSubmit: (skillPaths: string[]) => void;
  onCancel: () => void;
}

export function PluginAddDialog(props: PluginAddDialogProps) {
  const { t, sourceText } = useText();
  const usable = () => props.preview.skills.filter((skill) => skill.problem === null).map((skill) => skill.path);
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
            <Dialog.Description class="plugin-dialog-description">{t("plugin.add.description")}</Dialog.Description>
            <dl class="plugin-preview-meta">
              <dt>{t("plugin.detail.source")}</dt>
              <dd>
                <code>{props.preview.sourcePath}</code>
              </dd>
              <dt>{props.preview.name}</dt>
              <dd>{t("plugin.detail.version", { version: props.preview.version })}</dd>
            </dl>
            <Show when={props.preview.description}>
              <p class="plugin-dialog-description">{props.preview.description}</p>
            </Show>
            <fieldset class="plugin-skill-picker">
              <legend>{t("plugin.add.skills")}</legend>
              <For each={props.preview.skills}>
                {(skill, index) => (
                  <label
                    for={`plugin-skill-${index()}`}
                    class={
                      skill.problem !== null ? "plugin-skill-choice plugin-skill-choice-broken" : "plugin-skill-choice"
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
                    </span>
                  </label>
                )}
              </For>
            </fieldset>
            <Show when={props.error}>
              {(message) => (
                <Alert tone="danger" role="alert">
                  <AlertDescription>{message()}</AlertDescription>
                </Alert>
              )}
            </Show>
            <footer class="plugin-dialog-footer">
              <Button variant="outline" disabled={props.pending} onClick={() => props.onCancel()}>
                {t("common.cancel")}
              </Button>
              <Button disabled={props.pending || selected().length === 0} onClick={() => props.onSubmit(selected())}>
                {props.pending ? t("plugin.add.submitting") : t("plugin.add.submit")}
              </Button>
              <Show when={selected().length === 0}>
                <p class="plugin-dialog-hint">{t("plugin.add.needSkill")}</p>
              </Show>
            </footer>
          </Dialog.Content>
        </Dialog.Overlay>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
