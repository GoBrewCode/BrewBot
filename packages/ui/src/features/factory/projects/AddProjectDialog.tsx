import type { ProjectFolderChoice, ProjectMode } from "@brewbot/contracts/ipc";
import { For, Show } from "solid-js";
import { Button } from "../../../button";
import { Checkbox } from "../../../checkbox";
import { Dialog } from "../../../complex";
import type { AgentProfile } from "../../../data";
import { Field, Input, NativeSelect } from "../../../form";
import { useText } from "../../../text";
import { AgentAvatar } from "../../agents/AgentAvatar";
import { formReady, modeOf, type ProjectFolderStep, type ProjectForm, repoRootOf } from "./projects-model";

export interface AddProjectDialogProps {
  mode: "add" | "attach";
  projectName?: string | undefined;
  folder: ProjectFolderChoice;
  step: ProjectFolderStep;
  agents: readonly AgentProfile[];
  form: ProjectForm;
  instructions?: string | undefined;
  busy: boolean;
  error?: string | undefined;
  onForm: (patch: Partial<ProjectForm>) => void;
  onInit: () => void;
  onUseRoot: () => void;
  onSubmit: () => void;
  onClose: () => void;
}

const MODES: readonly ProjectMode[] = ["simple", "slpc"];

export function AddProjectDialog(props: AddProjectDialogProps) {
  const { t } = useText();
  const adding = () => props.mode === "add";
  const title = () => (adding() ? t("factoryProjects.dialog.add.title") : t("factoryProjects.dialog.attach.title"));
  const description = () => {
    if (props.step === "init") return t("factoryProjects.dialog.init.description", { path: props.folder.path });
    if (props.step === "root")
      return t("factoryProjects.dialog.root.description", { path: props.folder.path, root: repoRootOf(props.folder) });
    if (props.step === "bare") return t("factoryProjects.dialog.bare");
    return adding()
      ? t("factoryProjects.dialog.add.description")
      : t("factoryProjects.dialog.attach.description", { name: props.projectName ?? "" });
  };
  const members = () => props.agents.filter((agent) => props.form.memberAgentIds.includes(agent.id));
  const toggleMember = (agentId: string, checked: boolean) => {
    const memberAgentIds = checked
      ? [...props.form.memberAgentIds, agentId]
      : props.form.memberAgentIds.filter((id) => id !== agentId);
    const keepLead = props.form.leadAgentId !== null && memberAgentIds.includes(props.form.leadAgentId);
    props.onForm({ memberAgentIds, leadAgentId: keepLead ? props.form.leadAgentId : (memberAgentIds[0] ?? null) });
  };
  const canSubmit = () =>
    !props.busy &&
    props.step === "form" &&
    (adding() ? formReady(props.form) : props.form.mainBranch.trim().length > 0);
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
              <Dialog.Title class="factory-dialog-title">{title()}</Dialog.Title>
              <Dialog.Description class="factory-dialog-description">{description()}</Dialog.Description>
            </header>
            <Show when={props.step === "form"}>
              <div class="factory-dialog-body">
                <Field label={t("factoryProjects.dialog.folder")}>
                  <span class="factory-dialog-path">{props.folder.path}</span>
                </Field>
                <Show when={!adding() && props.instructions}>
                  {(text) => (
                    <Field label={t("factoryProjects.dialog.instructions.title")}>
                      <pre class="factory-dialog-instructions">{text()}</pre>
                      <div class="factory-bot-option">
                        <Checkbox
                          id="factory-keep-instructions"
                          checked={props.form.keepInstructions}
                          onChange={(event) => props.onForm({ keepInstructions: event.currentTarget.checked })}
                        />
                        <label for="factory-keep-instructions">{t("factoryProjects.dialog.instructions.keep")}</label>
                      </div>
                    </Field>
                  )}
                </Show>
                <Show when={adding()}>
                  <Field label={t("factoryProjects.dialog.name")} required>
                    <Input
                      value={props.form.name}
                      onInput={(event) => props.onForm({ name: event.currentTarget.value })}
                    />
                  </Field>
                </Show>
                <Field label={t("factoryProjects.dialog.mainBranch")} required>
                  <Input
                    value={props.form.mainBranch}
                    onInput={(event) => props.onForm({ mainBranch: event.currentTarget.value })}
                  />
                </Field>
                <Show when={adding()}>
                  <Field label={t("factoryProjects.dialog.mode")}>
                    <NativeSelect
                      value={props.form.mode}
                      onChange={(event) => {
                        const mode = modeOf(event.currentTarget.value);
                        if (mode) props.onForm({ mode });
                      }}
                    >
                      <For each={MODES}>
                        {(mode) => (
                          <option value={mode}>
                            {t(mode === "simple" ? "factoryProjects.mode.simple" : "factoryProjects.mode.slpc")}
                          </option>
                        )}
                      </For>
                    </NativeSelect>
                  </Field>
                  <fieldset class="factory-bots">
                    <legend>{t("factoryProjects.dialog.bots")}</legend>
                    <Show when={props.agents.length > 0} fallback={<p>{t("factoryProjects.dialog.noBots")}</p>}>
                      <div class="factory-bot-list">
                        <For each={props.agents}>
                          {(agent) => (
                            <div class="factory-bot-option">
                              <Checkbox
                                id={`factory-bot-${agent.id}`}
                                checked={props.form.memberAgentIds.includes(agent.id)}
                                onChange={(event) => toggleMember(agent.id, event.currentTarget.checked)}
                              />
                              <AgentAvatar agent={agent} motion="idle" />
                              <label for={`factory-bot-${agent.id}`}>{agent.name}</label>
                            </div>
                          )}
                        </For>
                      </div>
                    </Show>
                    <Show when={members().length === 0 && props.agents.length > 0}>
                      <p>{t("factoryProjects.dialog.botsHint")}</p>
                    </Show>
                  </fieldset>
                  <Field label={t("factoryProjects.dialog.lead")}>
                    <NativeSelect
                      value={props.form.leadAgentId ?? ""}
                      disabled={members().length === 0}
                      onChange={(event) => props.onForm({ leadAgentId: event.currentTarget.value || null })}
                    >
                      <For each={members()}>{(agent) => <option value={agent.id}>{agent.name}</option>}</For>
                    </NativeSelect>
                  </Field>
                </Show>
              </div>
            </Show>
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
              <Show when={props.step === "init"}>
                <Button variant="default" disabled={props.busy} onClick={() => props.onInit()}>
                  {t("factoryProjects.dialog.init.confirm")}
                </Button>
              </Show>
              <Show when={props.step === "root"}>
                <Button variant="default" disabled={props.busy} onClick={() => props.onUseRoot()}>
                  {t("factoryProjects.dialog.root.confirm")}
                </Button>
              </Show>
              <Show when={props.step === "form"}>
                <Button variant="default" disabled={!canSubmit()} onClick={() => props.onSubmit()}>
                  {props.busy
                    ? t("factoryProjects.saving")
                    : adding()
                      ? t("factoryProjects.dialog.submit")
                      : t("factoryProjects.dialog.save")}
                </Button>
              </Show>
            </footer>
          </Dialog.Content>
        </Dialog.Overlay>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
