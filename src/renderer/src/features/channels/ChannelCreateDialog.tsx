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
import { createEffect, createMemo, createSignal, createStore, For, onSettled, Show, snapshot } from "solid-js";
import { actionToast } from "../../action-toast";
import { setUpNewGroup } from "../plugins/group-plugins-controller";
import { desktopPluginsHost } from "../plugins/plugins-port";
import { useServers } from "../servers/servers-context";
import { joinSupervisorChannels } from "../slpc-board/slpc-channel-roles";
import { useChannels } from "./channels-context";
import { emptyChannelDraft, matchesAgentSearch, slpcRolesOf, toggleChannelMember } from "./channels-draft";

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
  const [overlay, setOverlay] = createSignal<HTMLElement>();
  const agentName = (agentId: string) => agentList().find((agent) => agent.id === agentId)?.name ?? agentId;
  const [savedSupervisor, setSavedSupervisor] = createSignal<string | null>(null);
  const [supervisorSettled, setSupervisorSettled] = createSignal(false);
  const supervisorId = () => agentList().find((agent) => agent.id === savedSupervisor())?.id ?? null;
  const memberRoles = createMemo(() =>
    slpcRolesOf(
      draft.members.map(({ agentId }) => ({ id: agentId, name: agentName(agentId) })),
      roles(),
      supervisorId(),
    ),
  );
  const roleOf = (agentId: string): SlpcRoleChoice => memberRoles()[agentId] ?? "none";
  const holderOf = (role: SlpcRoleChoice) => draft.members.find((member) => roleOf(member.agentId) === role)?.agentId;
  const slpcReady = () => !slpc() || (holderOf("supervisor") !== undefined && holderOf("lead") !== undefined);
  const replacedSupervisor = () => {
    const next = holderOf("supervisor");
    const previous = supervisorId();
    return next !== undefined && previous !== null && next !== previous
      ? { name: agentName(next), old: agentName(previous) }
      : null;
  };
  function chooseRole(agentId: string, role: SlpcRoleChoice) {
    const previous = role === "lead" || role === "supervisor" ? holderOf(role) : undefined;
    if (role === "supervisor") setSupervisorSettled(true);
    setRoles((current) => ({ ...current, ...(previous ? { [previous]: "peer" } : {}), [agentId]: role }));
  }
  function toggleMember(agentId: string, checked: boolean) {
    if (agentId === supervisorId()) setSupervisorSettled(true);
    toggle(agentId, checked);
  }
  createEffect(
    () => (slpc() && !supervisorSettled() ? supervisorId() : null),
    (supervisor) => {
      if (supervisor && !draft.members.some((member) => member.agentId === supervisor)) toggle(supervisor, true);
    },
  );
  void port.list().then(setLibrary, () => setLibrary([]));
  void port.supervisor().then(setSavedSupervisor, () => undefined);
  function setSlpcOn(on: boolean) {
    setSlpc(on);
    setPlugins((current) => pluginsAfterSlpcSwitch(current, on, slpcPluginTouched()));
  }
  function togglePlugin(pluginId: string, checked: boolean) {
    if (pluginId === SLPC_PLUGIN_ID) setSlpcPluginTouched(true);
    setPlugins((current) => (checked ? [...new Set([...current, pluginId])] : current.filter((id) => id !== pluginId)));
  }
  async function saveGroup(): Promise<void> {
    if (saving() || !slpcReady()) return;
    setSaving(true);
    const group = snapshot(draft);
    const groupDraft = slpc() ? { ...group, leadAgentId: holderOf("lead") ?? group.leadAgentId } : group;
    try {
      const saved = await channels.command({
        type: "save",
        operationId: crypto.randomUUID(),
        channelId,
        draft: groupDraft,
      });
      if (!saved) return;
      const chosen = library()
        .filter((plugin) => plugins().includes(plugin.id))
        .map((plugin) => ({ pluginId: plugin.id, name: plugin.name }));
      const roles = slpc()
        ? groupDraft.members.flatMap((member) => {
            const role = roleOf(member.agentId);
            return role === "none" ? [] : [{ agentId: member.agentId, role }];
          })
        : [];
      const supervisor = slpc() ? holderOf("supervisor") : undefined;
      const joined =
        supervisor === undefined || supervisor === supervisorId()
          ? true
          : await joinSupervisorChannels({
              agentId: supervisor,
              channels: snapshot(channels.state.channels),
              exceptChannelId: channelId,
              roles: (id) => port.roles(id),
              save: (id, next) =>
                channels.command({
                  type: "save",
                  operationId: crypto.randomUUID(),
                  channelId: id,
                  draft: next,
                  update: true,
                }),
            }).catch(() => false);
      const failures = await setUpNewGroup(port, {
        channelId,
        plugins: chosen,
        roles,
        roleName: t("plugin.create.slpc"),
        message: (caught) => errorMessage(caught, t("plugin.group.loadFailed")),
      });
      if (failures > 0 || !joined)
        actionToast.error(t("plugin.create.setupFailed"), {
          action: { label: t("plugin.create.openSettings"), onClick: () => void channels.editChannel(channelId) },
        });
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
        <Dialog.Overlay ref={setOverlay} class="channel-dialog-backdrop">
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
                                onChange={(event) => toggleMember(agent.id, event.currentTarget.checked)}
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
                <fieldset class="group-slpc-roles">
                  <For each={draft.members}>
                    {(member) => {
                      const name = () => agentName(member.agentId);
                      const selectId = `group-slpc-role-${member.agentId}`;
                      return (
                        <div class="group-slpc-role-row">
                          <span class="group-slpc-role-name">{name()}</span>
                          <SlpcRoleSelect
                            id={selectId}
                            label={t("plugin.create.roleFor", { name: name() })}
                            value={roleOf(member.agentId)}
                            disabled={channels.state.pending}
                            mount={overlay()}
                            onChange={(role) => chooseRole(member.agentId, role)}
                          />
                        </div>
                      );
                    }}
                  </For>
                  <Show when={replacedSupervisor()}>
                    {(replaced) => (
                      <p class="group-plugins-hint" role="status">
                        {t("plugin.create.supervisorReplaces", { name: replaced().name, old: replaced().old })}
                      </p>
                    )}
                  </Show>
                  <Show when={!slpcReady()}>
                    <p class="group-plugins-hint" role="status">
                      {t("plugin.create.slpcNeeds")}
                    </p>
                  </Show>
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
                  disabled={
                    channels.state.pending || saving() || !draft.name.trim() || !draft.members.length || !slpcReady()
                  }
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
