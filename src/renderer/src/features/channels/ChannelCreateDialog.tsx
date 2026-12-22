import type { ChannelDraft, PluginSummary } from "@brewbot/contracts/ipc";
import {
  Alert,
  AlertDescription,
  Button,
  Checkbox,
  Dialog,
  ErrorReference,
  Field,
  IconButton,
  Input,
  Search,
  SwitchField,
  UsersRound,
  X,
} from "@brewbot/ui";
import { createScrollFades } from "@brewbot/ui/components/createScrollFades";
import { ChannelMemberRow } from "@brewbot/ui/features/channels/ChannelMemberRow";
import { GroupPluginPicker, type SlpcRoleChoice, SlpcRoleSelect } from "@brewbot/ui/features/plugins/GroupPluginPicker";
import { pluginsAfterSlpcSwitch, SLPC_PLUGIN_ID } from "@brewbot/ui/features/plugins/plugin-model";
import { useText } from "@brewbot/ui/text";
import { createEffect, createSignal, createStore, For, onSettled, Show, snapshot } from "solid-js";
import { addPendingGroupInstall, installGroupPlugins } from "../plugins/group-plugins-controller";
import { desktopPluginsHost } from "../plugins/plugins-port";
import { useServers } from "../servers/servers-context";
import { useChannels } from "./channels-context";
import { emptyChannelDraft, matchesAgentSearch, toggleChannelMember } from "./channels-draft";

export function ChannelCreateDialog() {
  const channels = useChannels();
  const { t, sourceText, errorMessage } = useText();
  const agentList = channels.agents;
  const channelId = crypto.randomUUID();
  const [draft, setDraft] = createStore<ChannelDraft>(emptyChannelDraft());
  const [view, setView] = createStore({ search: "" });
  const filtered = () => agentList().filter((agent) => matchesAgentSearch(agent, view.search));
  let listBody: HTMLDivElement | undefined;
  const [listHeight, setListHeight] = createSignal<string>();
  const listFades = createScrollFades();
  onSettled(() => listFades.stop);
  createEffect(
    () => filtered(),
    () => {
      const height = listBody?.getBoundingClientRect().height;
      if (height) setListHeight(`${height}px`);
      listFades.remeasure();
    },
  );
  const toggle = (agentId: string, checked: boolean) =>
    setDraft((state) => {
      toggleChannelMember(state, agentId, checked);
    });
  const port = desktopPluginsHost(useServers().activeServerId());
  const [library, setLibrary] = createSignal<PluginSummary[]>([]);
  const [plugins, setPlugins] = createSignal<string[]>([]);
  const [slpc, setSlpc] = createSignal(false);
  const [slpcPluginTouched, setSlpcPluginTouched] = createSignal(false);
  const [roles, setRoles] = createSignal<Readonly<Record<string, SlpcRoleChoice>>>({});
  const [saving, setSaving] = createSignal(false);
  const roleOf = (agentId: string): SlpcRoleChoice =>
    roles()[agentId] ?? (draft.leadAgentId === agentId ? "lead" : "none");
  void port.list().then(setLibrary, () => setLibrary([]));
  function setSlpcOn(on: boolean) {
    setSlpc(on);
    setPlugins((current) => pluginsAfterSlpcSwitch(current, on, slpcPluginTouched()));
  }
  function togglePlugin(pluginId: string, checked: boolean) {
    if (pluginId === SLPC_PLUGIN_ID) setSlpcPluginTouched(true);
    setPlugins((current) => (checked ? [...new Set([...current, pluginId])] : current.filter((id) => id !== pluginId)));
  }
  async function saveGroup(): Promise<void> {
    if (saving()) return;
    setSaving(true);
    try {
      const saved = await channels.command({
        type: "save",
        operationId: crypto.randomUUID(),
        channelId,
        draft: snapshot(draft),
      });
      if (!saved) return;
      const chosen = library()
        .filter((plugin) => plugins().includes(plugin.id))
        .map((plugin) => ({ pluginId: plugin.id, name: plugin.name }));
      await installGroupPlugins(port, channelId, chosen, (caught) =>
        errorMessage(caught, t("plugin.group.loadFailed")),
      );
      if (!slpc()) return;
      for (const member of snapshot(draft).members) {
        const role = roleOf(member.agentId);
        if (role === "none") continue;
        try {
          await port.setRole(channelId, member.agentId, role);
        } catch (caught) {
          addPendingGroupInstall(channelId, {
            pluginId: "",
            name: t("plugin.create.slpc"),
            error: errorMessage(caught, t("plugin.group.loadFailed")),
          });
        }
      }
    } finally {
      setSaving(false);
    }
  }
  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) channels.closeEditor();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay class="channel-dialog-backdrop">
          <Dialog.Content class="channel-create-dialog">
            <header class="channel-dialog-header">
              <Dialog.Title>{t("sidebar.new.channel")}</Dialog.Title>
              <IconButton label={t("channel.create.close")} variant="ghost" onClick={channels.closeEditor}>
                <X />
              </IconButton>
            </header>
            <form
              class="channel-create-form"
              onSubmit={(event) => {
                event.preventDefault();
                void saveGroup();
              }}
            >
              <Show when={channels.state.error}>
                {(message) => (
                  <Alert tone="danger" role="alert">
                    <AlertDescription>
                      {sourceText(message())}
                      <ErrorReference reference={channels.state.errorReference} />
                    </AlertDescription>
                  </Alert>
                )}
              </Show>
              <Field label={t("channel.form.name")}>
                <Input
                  size="lg"
                  placeholder={t("channel.form.namePlaceholder")}
                  required
                  value={draft.name}
                  onValueChange={(name) =>
                    setDraft((state) => {
                      state.name = name;
                    })
                  }
                />
              </Field>
              <fieldset class="channel-picker">
                <legend>{t("channel.create.addAgents")}</legend>
                <label class="search-field channel-member-search">
                  <span class="sr-only">{t("channel.create.searchAgents")}</span>
                  <Search class="channel-search-icon" aria-hidden="true" />
                  <Input
                    type="search"
                    aria-label={t("channel.create.searchAgents")}
                    placeholder={t("channel.create.searchAgents")}
                    value={view.search}
                    onValueChange={(search) =>
                      setView((state) => {
                        state.search = search;
                      })
                    }
                  />
                </label>
                <div
                  ref={listFades.bind}
                  class={["channel-picker-list t-resize", listFades.classes()]}
                  style={{ height: listHeight() }}
                  onScroll={listFades.measure}
                >
                  <div ref={listBody} class="channel-picker-body">
                    <For each={filtered()}>
                      {(agent) => (
                        <label class="channel-picker-entry" for={`channel-member-${agent.id}`}>
                          <ChannelMemberRow
                            agent={agent}
                            fallbackName={agent.name}
                            description={agent.description}
                            leading={
                              <Checkbox
                                id={`channel-member-${agent.id}`}
                                checked={draft.members.some((member) => member.agentId === agent.id)}
                                onChange={(event) => toggle(agent.id, event.currentTarget.checked)}
                              />
                            }
                          />
                        </label>
                      )}
                    </For>
                    <Show when={!filtered().length}>
                      <div class="channel-picker-empty">
                        <Show when={!agentList().length}>
                          <UsersRound aria-hidden="true" />
                        </Show>
                        <p>{agentList().length ? t("channel.create.noMatches") : t("sidebar.empty.noAgents")}</p>
                        <Show when={!agentList().length}>
                          <span>{t("channel.create.noAgentsHint")}</span>
                        </Show>
                      </div>
                    </Show>
                  </div>
                </div>
              </fieldset>
              <SwitchField
                checked={slpc()}
                disabled={channels.state.pending}
                onChange={setSlpcOn}
                label={t("plugin.create.slpc")}
                description={t("plugin.create.slpcHint")}
              />
              <Show when={slpc()}>
                <fieldset class="channel-slpc-roles">
                  <For each={draft.members}>
                    {(member) => {
                      const name = () =>
                        agentList().find((agent) => agent.id === member.agentId)?.name ?? member.agentId;
                      return (
                        <div class="channel-slpc-role-row">
                          <span>{name()}</span>
                          <SlpcRoleSelect
                            label={t("plugin.create.roleFor", { name: name() })}
                            value={roleOf(member.agentId)}
                            disabled={channels.state.pending}
                            onChange={(role) => setRoles((current) => ({ ...current, [member.agentId]: role }))}
                          />
                        </div>
                      );
                    }}
                  </For>
                </fieldset>
              </Show>
              <GroupPluginPicker
                plugins={library()}
                checked={plugins()}
                disabled={channels.state.pending}
                onToggle={togglePlugin}
              />
              <footer class="channel-editor-footer">
                <Button
                  type="submit"
                  disabled={channels.state.pending || saving() || !draft.name.trim() || !draft.members.length}
                >
                  {t("common.create")}
                </Button>
              </footer>
            </form>
          </Dialog.Content>
        </Dialog.Overlay>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
