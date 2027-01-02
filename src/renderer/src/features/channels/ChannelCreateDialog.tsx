import {
  type ChannelDraft,
  type PluginSummary,
  SLPC_REQUIRED_ROLES,
  SLPC_ROLES,
  type SlpcCompanyRole,
  type SlpcRole,
} from "@brewbot/contracts/ipc";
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
import { ROLE_KEY } from "@brewbot/ui/features/slpc-board/slpc-board-model";
import { useText } from "@brewbot/ui/text";
import { createEffect, createMemo, createSignal, createStore, For, onSettled, Show, snapshot } from "solid-js";
import { actionToast } from "../../app/action-toast";
import { setUpNewGroup } from "../plugins/group-plugins-controller";
import { pluginsPageAvailable } from "../plugins/plugins-access";
import { desktopPluginsHost } from "../plugins/plugins-port";
import { useServers } from "../servers/servers-context";
import { appointCompanyRole, companyBotName, defaultChief } from "../slpc-board/slpc-company";
import { useActiveHarnessHost } from "../slpc-board/slpc-harness-access";
import { useChannels } from "./channels-context";
import { emptyChannelDraft, matchesAgentSearch, slpcRolesOf, toggleChannelMember } from "./channels-draft";

const COMPANY_ROLES = ["supervisor", "chief"] as const satisfies readonly SlpcCompanyRole[];

export function ChannelCreateDialog() {
  const channels = useChannels();
  const { t, sourceText, errorMessage } = useText();
  const agentList = channels.agents;
  const department = channels.state.department;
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
  const { activeServer, activeServerId } = useServers();
  const port = desktopPluginsHost(activeServerId());
  const harness = useActiveHarnessHost();
  const [library, setLibrary] = createSignal<PluginSummary[]>([]);
  const [plugins, setPlugins] = createSignal<string[]>(department ? pluginsAfterSlpcSwitch([], true, false) : []);
  const [slpc, setSlpc] = createSignal(department);
  const [slpcPluginTouched, setSlpcPluginTouched] = createSignal(false);
  const [roles, setRoles] = createSignal<Readonly<Record<string, SlpcRoleChoice>>>({});
  const [saving, setSaving] = createSignal(false);
  const [overlay, setOverlay] = createSignal<HTMLElement>();
  const agentName = (agentId: string) => agentList().find((agent) => agent.id === agentId)?.name ?? agentId;
  const [saved, setSaved] = createSignal<Record<SlpcCompanyRole, string | null> | null>(null);
  const [settled, setSettled] = createSignal<readonly SlpcCompanyRole[]>([]);
  const createdBots: Partial<Record<SlpcRole, string>> = {};
  const companyId = (role: SlpcCompanyRole) =>
    agentList().find((agent) => agent.id === saved()?.[role])?.id ??
    (role === "chief" && saved() !== null ? defaultChief(agentList())?.id : undefined) ??
    null;
  const memberRoles = createMemo(() =>
    slpcRolesOf(
      draft.members.map(({ agentId }) => ({ id: agentId, name: agentName(agentId) })),
      roles(),
      { supervisor: companyId("supervisor"), chief: companyId("chief") },
    ),
  );
  const roleOf = (agentId: string): SlpcRoleChoice => memberRoles()[agentId] ?? "none";
  const holderOf = (role: SlpcRoleChoice) => draft.members.find((member) => roleOf(member.agentId) === role)?.agentId;
  const needsNewChief = () =>
    slpc() && saved() !== null && companyId("chief") === null && holderOf("chief") === undefined;
  const missingRoles = () => SLPC_REQUIRED_ROLES.filter((role) => holderOf(role) === undefined);
  const replacedSupervisor = () => {
    const next = holderOf("supervisor");
    const previous = companyId("supervisor");
    return next !== undefined && previous !== null && next !== previous
      ? { name: agentName(next), old: agentName(previous) }
      : null;
  };
  function chooseRole(agentId: string, role: SlpcRoleChoice) {
    const previous = role === "lead" || role === "supervisor" || role === "chief" ? holderOf(role) : undefined;
    if (role === "supervisor" || role === "chief") setSettled((current) => [...current, role]);
    setRoles((current) => ({ ...current, ...(previous ? { [previous]: "peer" } : {}), [agentId]: role }));
  }
  function toggleMember(agentId: string, checked: boolean) {
    for (const role of COMPANY_ROLES) if (agentId === companyId(role)) setSettled((current) => [...current, role]);
    toggle(agentId, checked);
  }
  createEffect(
    () => (slpc() ? COMPANY_ROLES.filter((role) => !settled().includes(role)).map(companyId) : []),
    (holders) => {
      for (const holder of holders)
        if (holder !== null && !draft.members.some((member) => member.agentId === holder)) toggle(holder, true);
    },
  );
  if (pluginsPageAvailable(activeServer())) void port.list().then(setLibrary, () => setLibrary([]));
  void Promise.all([port.supervisor(), port.chief()]).then(
    ([supervisor, chief]) => setSaved({ supervisor, chief }),
    () => undefined,
  );
  function setSlpcOn(on: boolean) {
    setSlpc(on);
    setPlugins((current) => pluginsAfterSlpcSwitch(current, on, slpcPluginTouched()));
  }
  function togglePlugin(pluginId: string, checked: boolean) {
    if (pluginId === SLPC_PLUGIN_ID) {
      setSlpcPluginTouched(true);
      setSlpc(checked);
    }
    setPlugins((current) => (checked ? [...new Set([...current, pluginId])] : current.filter((id) => id !== pluginId)));
  }
  async function teamHolders(): Promise<Partial<Record<SlpcRole, string>>> {
    const holders: Partial<Record<SlpcRole, string>> = {};
    if (!slpc()) return holders;
    const added: SlpcRole[] = [...(needsNewChief() ? (["chief"] as const) : []), ...missingRoles()];
    for (const role of COMPANY_ROLES) {
      const id = holderOf(role);
      if (id !== undefined) holders[role] = id;
    }
    for (const role of added) {
      const known = role === "supervisor" ? companyId(role) : null;
      const id = known ?? createdBots[role] ?? (await port.createCompanyBot(role, draft.name));
      if (known === null) createdBots[role] = id;
      holders[role] = id;
    }
    return holders;
  }
  async function appoint(role: SlpcCompanyRole, agentId: string): Promise<boolean> {
    return appointCompanyRole({
      agentId,
      role,
      channels: snapshot(channels.state.channels),
      exceptChannelId: channelId,
      roles: (id) => port.roles(id),
      setRole: (id, holder, company) => port.setRole(id, holder, company),
      save: (id, next) =>
        channels.command({
          type: "save",
          operationId: crypto.randomUUID(),
          channelId: id,
          draft: next,
          update: true,
        }),
    }).catch(() => false);
  }
  async function saveGroup(): Promise<void> {
    if (saving()) return;
    setSaving(true);
    const group = snapshot(draft);
    const members = memberRoles();
    const savedHolders = saved();
    const lead = holderOf("lead");
    try {
      const holders = await teamHolders();
      const added = Object.values(holders).filter((id) => !group.members.some((member) => member.agentId === id));
      const groupDraft = slpc()
        ? {
            ...group,
            members: [...group.members, ...added.map((agentId) => ({ agentId }))],
            leadAgentId: lead ?? holders.lead ?? group.leadAgentId,
          }
        : group;
      const done = await channels.command({
        type: "save",
        operationId: crypto.randomUUID(),
        channelId,
        draft: groupDraft,
      });
      if (!done) return;
      const chosen = library()
        .filter((plugin) => plugins().includes(plugin.id))
        .map((plugin) => ({ pluginId: plugin.id, name: plugin.name }));
      const roles = slpc()
        ? groupDraft.members.flatMap(({ agentId }) => {
            const role = SLPC_ROLES.find((held) => holders[held] === agentId) ?? members[agentId] ?? "none";
            return role === "none" ? [] : [{ agentId, role }];
          })
        : [];
      let joined = true;
      for (const role of COMPANY_ROLES) {
        const holder = holders[role];
        if (holder !== undefined && holder !== savedHolders?.[role]) joined = (await appoint(role, holder)) && joined;
      }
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
    } catch (caught) {
      actionToast.error(errorMessage(caught, t("agent.error.createFailed")));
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
              <Dialog.Title>{t(department ? "slpcBoard.org.newDepartment" : "sidebar.new.channel")}</Dialog.Title>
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
              <Show when={activeServer()?.kind !== "remote" || harness()}>
                <SwitchField
                  checked={slpc()}
                  disabled={channels.state.pending}
                  onChange={setSlpcOn}
                  label={t("plugin.create.slpc")}
                  description={t("plugin.create.slpcHint")}
                />
              </Show>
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
                  <Show when={needsNewChief()}>
                    <p class="group-plugins-hint">{t("plugin.create.newChief", { name: companyBotName("chief") })}</p>
                  </Show>
                  <Show when={replacedSupervisor()}>
                    {(replaced) => (
                      <p class="group-plugins-hint" role="status">
                        {t("plugin.create.supervisorReplaces", { name: replaced().name, old: replaced().old })}
                      </p>
                    )}
                  </Show>
                  <Show when={missingRoles().length > 0}>
                    <p class="group-plugins-hint" role="status">
                      {t("plugin.create.addsRoles", {
                        roles: missingRoles()
                          .map((role) => t(ROLE_KEY[role]))
                          .join(", "),
                      })}
                    </p>
                  </Show>
                </fieldset>
              </Show>
              <Show when={pluginsPageAvailable(activeServer())}>
                <GroupPluginPicker
                  plugins={library()}
                  checked={plugins()}
                  disabled={channels.state.pending}
                  onToggle={togglePlugin}
                />
              </Show>
              <footer class="channel-editor-footer">
                <Button
                  type="submit"
                  disabled={
                    channels.state.pending || saving() || !draft.name.trim() || (!slpc() && !draft.members.length)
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
