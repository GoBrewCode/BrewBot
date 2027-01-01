import type { ProjectMode, ProjectModels, ProjectSummary, ProjectUpdateInput } from "@brewbot/contracts/ipc";
import { createSignal, Show } from "solid-js";
import { Button } from "../../../button";
import { Dialog } from "../../../complex";
import { Field, Input, NativeSelect } from "../../../form";
import { useText } from "../../../text";
import { modeOf } from "./projects-model";

export interface ProjectSettingsFormProps {
  project: ProjectSummary;
  busy: boolean;
  error?: string | undefined;
  onSave: (patch: ProjectUpdateInput) => void;
  onRemove: () => void;
  onClose?: (() => void) | undefined;
}

export interface ProjectSettingsDialogProps extends ProjectSettingsFormProps {
  onClose: () => void;
}

export function ProjectSettingsDialog(props: ProjectSettingsDialogProps) {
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
            <ProjectSettingsForm {...props} />
          </Dialog.Content>
        </Dialog.Overlay>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function ProjectSettingsForm(props: ProjectSettingsFormProps) {
  const { t } = useText();
  const [mainBranch, setMainBranch] = createSignal(props.project.mainBranch);
  const [mode, setMode] = createSignal<ProjectMode>(props.project.mode);
  const [threadLimit, setThreadLimit] = createSignal(String(props.project.threadLimit));
  const [models, setModels] = createSignal<ProjectModels>({ ...props.project.models });
  const limitValid = () => {
    const value = Number(threadLimit());
    return Number.isInteger(value) && value >= 1 && value <= 64;
  };
  const canSave = () => !props.busy && mainBranch().trim().length > 0 && limitValid();
  const modelValue = (value: string | null) => value ?? "";
  const setModel = (key: keyof ProjectModels, value: string) =>
    setModels((current) => ({ ...current, [key]: value.trim() === "" ? null : value.trim() }));
  function save() {
    if (!canSave()) return;
    props.onSave({
      channelId: props.project.channelId,
      mainBranch: mainBranch().trim(),
      mode: mode(),
      threadLimit: Number(threadLimit()),
      models: models(),
    });
  }
  return (
    <section
      class="fh-rules factory-settings"
      aria-label={t("factoryProjects.settings.title", { name: props.project.name })}
      aria-busy={props.busy ? "true" : undefined}
    >
      <div class="factory-dialog-body">
        <Field label={t("factoryProjects.dialog.mainBranch")} required>
          <Input value={mainBranch()} onInput={(event) => setMainBranch(event.currentTarget.value)} />
        </Field>
        <Field label={t("factoryProjects.dialog.mode")}>
          <NativeSelect
            value={mode()}
            onChange={(event) => {
              const next = modeOf(event.currentTarget.value);
              if (next) setMode(next);
            }}
          >
            <option value="simple">{t("factoryProjects.mode.simple")}</option>
            <option value="slpc">{t("factoryProjects.mode.slpc")}</option>
          </NativeSelect>
        </Field>
        <Field
          label={t("factoryProjects.settings.threadLimit")}
          description={t("factoryProjects.settings.threadLimitHint")}
          error={limitValid() ? undefined : t("factoryProjects.settings.threadLimitInvalid")}
        >
          <Input
            type="number"
            min="1"
            max="64"
            value={threadLimit()}
            onInput={(event) => setThreadLimit(event.currentTarget.value)}
          />
        </Field>
        <Field label={t("factoryProjects.settings.modelLight")}>
          <Input
            value={modelValue(models().light)}
            placeholder={t("factoryProjects.settings.none")}
            onInput={(event) => setModel("light", event.currentTarget.value)}
          />
        </Field>
        <Field label={t("factoryProjects.settings.modelMedium")}>
          <Input
            value={modelValue(models().medium)}
            placeholder={t("factoryProjects.settings.none")}
            onInput={(event) => setModel("medium", event.currentTarget.value)}
          />
        </Field>
        <Field label={t("factoryProjects.settings.modelHeavy")}>
          <Input
            value={modelValue(models().heavy)}
            placeholder={t("factoryProjects.settings.none")}
            onInput={(event) => setModel("heavy", event.currentTarget.value)}
          />
        </Field>
      </div>
      <Show when={props.error}>
        {(message) => (
          <p class="factory-dialog-error" role="alert">
            {message()}
          </p>
        )}
      </Show>
      <footer class="factory-dialog-actions factory-dialog-actions-split">
        <Button
          variant="destructive-ghost"
          class="factory-settings-remove"
          disabled={props.busy}
          onClick={() => props.onRemove()}
        >
          {t("factoryProjects.project.remove")}
        </Button>
        <span class="factory-grow" />
        <Show when={props.onClose}>
          {(close) => (
            <Button variant="outline" disabled={props.busy} onClick={() => close()()}>
              {t("factoryProjects.cancel")}
            </Button>
          )}
        </Show>
        <Button variant="default" disabled={!canSave()} onClick={save}>
          {props.busy ? t("factoryProjects.saving") : t("factoryProjects.save")}
        </Button>
      </footer>
    </section>
  );
}
