import type { LibrarySkill } from "@brewbot/contracts/ipc";
import { Button, Checkbox, Dialog, IconButton, X } from "@brewbot/ui";
import { AgentAvatar } from "@brewbot/ui/features/agents/AgentAvatar";
import type { SkillsModel } from "@brewbot/ui/features/skills/skills-view-model";
import { useText } from "@brewbot/ui/text";
import { createMemo, createSignal, For, onCleanup, Show } from "solid-js";
import { PluginAddFlow } from "../plugins/PluginAddFlow";
import { desktopPluginsHost } from "../plugins/plugins-port";

export interface AddSkillDialogProps {
  model: SkillsModel;
  serverId: string | undefined;
  initialBotId: string | null;
  onWriteSkill?: ((botId: string) => void) | undefined;
  onDone: () => void;
  onCancel: () => void;
}

export function AddSkillDialog(props: AddSkillDialogProps) {
  const { t, errorMessage } = useText();
  const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  onCleanup(() => {
    if (opener?.isConnected) opener.focus();
  });
  const [picked, setPicked] = createSignal<string[]>(props.initialBotId ? [props.initialBotId] : []);
  const [fromLibrary, setFromLibrary] = createSignal(false);
  const [fromSource, setFromSource] = createSignal(false);
  const port = desktopPluginsHost(props.serverId);
  const libraryRows = createMemo(() => props.model.librarySkills?.() ?? []);
  const toggle = (botId: string, on: boolean) =>
    setPicked((current) => (on ? [...current, botId] : current.filter((id) => id !== botId)));

  async function addLibrary(skill: LibrarySkill) {
    await props.model.changeSkill({ id: skill.id, name: skill.name }, { add: picked(), remove: [] });
    props.onDone();
  }

  async function installPlugin(pluginId: string) {
    for (const botId of picked()) await port.agentInstall(botId, pluginId);
  }

  return (
    <Show
      when={!fromSource()}
      fallback={
        <PluginAddFlow
          port={port}
          installedIds={[]}
          message={(caught) => errorMessage(caught, t("skills.page.error"))}
          onInstall={installPlugin}
          onClose={props.onDone}
        />
      }
    >
      <Dialog.Root open onOpenChange={(open) => !open && props.onCancel()}>
        <Dialog.Portal>
          <Dialog.Overlay class="ui-confirm-dialog-overlay">
            <Dialog.Content class="skills-add-dialog">
              <header class="skills-add-head">
                <Dialog.Title>{t("skills.add.title")}</Dialog.Title>
                <IconButton label={t("skills.add.cancel")} variant="ghost" onClick={props.onCancel}>
                  <X />
                </IconButton>
              </header>
              <fieldset class="skills-add-bots">
                <legend>{t("skills.add.bots")}</legend>
                <p class="skills-add-hint">{t("skills.add.botsHint")}</p>
                <ul class="skills-holder-list">
                  <For each={props.model.agents()} keyed={(bot) => bot.id}>
                    {(bot) => (
                      <li>
                        <span class="skills-holder">
                          <Checkbox
                            checked={picked().includes(bot().id)}
                            onChange={(event) => toggle(bot().id, event.currentTarget.checked)}
                          />
                          <span class="skills-holder-avatar" aria-hidden="true">
                            <AgentAvatar agent={bot()} motion="idle" />
                          </span>
                          <span>{bot().name || "--"}</span>
                        </span>
                      </li>
                    )}
                  </For>
                </ul>
              </fieldset>
              <Show when={fromLibrary()}>
                <ul class="skills-list">
                  <For
                    each={libraryRows()}
                    fallback={<p class="skills-add-hint">{t("skills.add.libraryEmpty")}</p>}
                    keyed={(skill) => skill.id}
                  >
                    {(skill) => (
                      <li class="skills-row">
                        <span class="skills-row-copy">
                          <span class="skills-row-name">{skill().name || "--"}</span>
                          <span class="skills-row-line">{skill().description || "--"}</span>
                        </span>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={picked().length === 0}
                          onClick={() => void addLibrary(skill())}
                        >
                          {t("skills.add.addCount", { count: picked().length })}
                        </Button>
                      </li>
                    )}
                  </For>
                </ul>
              </Show>
              <div class="skills-add-actions">
                <Button
                  type="button"
                  variant="outline"
                  disabled={picked().length === 0}
                  onClick={() => setFromLibrary(true)}
                >
                  {t("skills.add.fromLibrary")}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={picked().length === 0}
                  onClick={() => setFromSource(true)}
                >
                  {t("skills.add.fromSource")}
                </Button>
                <Show when={props.onWriteSkill}>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={picked().length === 0}
                    onClick={() => {
                      const first = picked()[0];
                      if (first) props.onWriteSkill?.(first);
                      props.onDone();
                    }}
                  >
                    {t("skills.add.write")}
                  </Button>
                </Show>
              </div>
              <Show when={picked().length === 0}>
                <p class="skills-add-hint">{t("skills.add.pickFirst")}</p>
              </Show>
            </Dialog.Content>
          </Dialog.Overlay>
        </Dialog.Portal>
      </Dialog.Root>
    </Show>
  );
}
