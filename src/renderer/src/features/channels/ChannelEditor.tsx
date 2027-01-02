import { INPUT_LIMITS } from "@brewbot/contracts/input-limits";
import {
  CHANNEL_PARALLEL_LIMIT,
  CHANNEL_PARALLEL_LIMIT_MAX,
  type Channel,
  type ChannelBrowser,
  type ChannelDraft,
  type ChannelIcon,
  type ChannelRetryRule,
  type SlpcRole,
} from "@brewbot/contracts/ipc";
import {
  Button,
  buttonVariants,
  ConfirmDialog,
  Crown,
  Input,
  ItemActions,
  ItemGroup,
  Listbox,
  Plus,
  Popover,
  Search,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  SwitchField,
  Tooltip,
} from "@brewbot/ui";
import { createScrollFades } from "@brewbot/ui/components/createScrollFades";
import { ResizableTextarea } from "@brewbot/ui/components/ResizableTextarea";
import { SettingsField, SettingsLinkGroup, SettingsLinkRow } from "@brewbot/ui/components/SettingsPanel";
import { AgentAvatar } from "@brewbot/ui/features/agents/AgentAvatar";
import { InstructionsLimit, instructionsTooLong } from "@brewbot/ui/features/agents/InstructionsLimit";
import { ChannelContextActions } from "@brewbot/ui/features/channels/ChannelContextActions";
import { type ChannelFolders, ChannelFoldersRow } from "@brewbot/ui/features/channels/ChannelFolders";
import { ChannelMemberRow } from "@brewbot/ui/features/channels/ChannelMemberRow";
import { ChannelPictureEditor } from "@brewbot/ui/features/channels/ChannelPictureEditor";
import { SlpcDepartments } from "@brewbot/ui/features/slpc-board/SlpcDepartments";
import { SlpcPlanDialog } from "@brewbot/ui/features/slpc-board/SlpcPlanDialog";
import { SlpcRoleSelect } from "@brewbot/ui/features/slpc-board/SlpcRoleSelect";
import { SlpcTeamGap } from "@brewbot/ui/features/slpc-board/SlpcTeamGap";
import { ROLE_KEY } from "@brewbot/ui/features/slpc-board/slpc-board-model";
import { ContentExitMotion } from "@brewbot/ui/menu-motion";
import { useText } from "@brewbot/ui/text";
import { createEffect, createMemo, createSignal, createStore, For, onSettled, Show } from "solid-js";
import { actionToast } from "../../app/action-toast";
import { setToonStageOpen, useToonStageOpen } from "../../preferences/toon-stage-preference";
import { newAgentInput } from "../agents/agent-create-input";
import { GroupPluginsSettings } from "../plugins/GroupPluginsSettings";
import { pluginsPageAvailable } from "../plugins/plugins-access";
import { desktopPluginsHost } from "../plugins/plugins-port";
import { useServers } from "../servers/servers-context";
import { createSlpcAutoAccept } from "../slpc-board/slpc-auto-accept";
import { createSlpcChannelRoles } from "../slpc-board/slpc-channel-roles";
import { appointCompanyRole } from "../slpc-board/slpc-company";
import { completeSlpcTeam } from "../slpc-board/slpc-complete-team";
import { useActiveHarnessHost } from "../slpc-board/slpc-harness-access";
import { useChannels } from "./channels-context";
import { matchesAgentSearch, toggleChannelMember } from "./channels-draft";

interface ChannelEditorProps {
  memoryCount: number;
  routineCount: number;
  onOpenMemories: () => void;
  onOpenRoutines: () => void;
  folders?: ChannelFolders | undefined;
  onOpenFolders: () => void;
}

const retryRules: ChannelRetryRule[] = ["wait", "backup", "lead"];
const parallelLimits = Array.from({ length: CHANNEL_PARALLEL_LIMIT_MAX }, (_, index) => index + 1);

export function ChannelEditor(props: ChannelEditorProps) {
  const channels = useChannels();
  const { t, format, errorMessage } = useText();
  const { activeServer, activeServerId } = useServers();
  const pluginsAvailable = () => pluginsPageAvailable(activeServer());
  const agentList = channels.agents;
  const channel = () => channels.state.page?.channel;
  const [archiving, setArchiving] = createSignal(false);
  const [archiveBusy, setArchiveBusy] = createSignal(false);
  const [archiveFailure, setArchiveFailure] = createSignal<unknown>(undefined);
  async function archiveChannel(channelId: string) {
    setArchiveBusy(true);
    setArchiveFailure(undefined);
    try {
      await channels.remove(channelId);
      setArchiving(false);
    } catch (error) {
      setArchiveFailure(error);
    } finally {
      setArchiveBusy(false);
    }
  }
  const harness = useActiveHarnessHost();
  const harnessRoles = createSlpcChannelRoles(harness, () => channel()?.id);
  const roleLabel = (agentId: string) => {
    const role = harnessRoles.roleOf(agentId);
    return role === null ? undefined : t(ROLE_KEY[role]);
  };
  async function chooseHarnessRole(agentId: string, role: SlpcRole | null) {
    try {
      const host = harness();
      const current = channel();
      const join =
        (role === "supervisor" || role === "chief") && host && current
          ? () =>
              appointCompanyRole({
                agentId,
                role,
                channels: channels.state.channels,
                exceptChannelId: current.id,
                roles: (id) => host.roles(id),
                setRole: (channelId, id, company) => host.setRole({ channelId, agentId: id, role: company }),
                save: (id, draft) =>
                  channels.command({
                    type: "save",
                    operationId: crypto.randomUUID(),
                    channelId: id,
                    draft,
                    update: true,
                  }),
              })
          : undefined;
      if (!(await harnessRoles.setRole(agentId, role, join))) actionToast.error(t("plugin.group.loadFailed"));
    } catch (caught: unknown) {
      actionToast.error(errorMessage(caught, t("plugin.group.loadFailed")));
    }
  }
  const [completing, setCompleting] = createSignal(false);
  async function completeTeam() {
    const host = harness();
    const current = channel();
    if (!host || !current || completing()) return;
    setCompleting(true);
    try {
      await completeSlpcTeam({
        channelId: current.id,
        channels: channels.state.channels,
        supervisorId: (await host.overview()).supervisorAgentId,
        roles: host.roles,
        setRole: (channelId, agentId, role) => host.setRole({ channelId, agentId, role }),
        save: (channelId, draft) =>
          channels.command({ type: "save", operationId: crypto.randomUUID(), channelId, draft, update: true }),
        createBot: desktopPluginsHost(activeServerId()).createCompanyBot,
      });
    } catch (caught: unknown) {
      actionToast.error(errorMessage(caught, t("slpcBoard.team.botError")));
    } finally {
      setCompleting(false);
    }
  }
  const toonStageOpen = useToonStageOpen();
  const [teamChannelId, setTeamChannelId] = createSignal<string | null>(null);
  const team = () => {
    const current = channel();
    if (!harness() || !current || current.id !== teamChannelId()) return undefined;
    const memberIds = current.members.map((member) => member.agentId);
    return {
      id: current.id,
      name: current.name,
      memberIds,
      roles: memberIds.flatMap((agentId) => {
        const role = harnessRoles.roleOf(agentId);
        return role === null ? [] : [{ agentId, role }];
      }),
    };
  };
  async function setTeamMember(agentId: string, present: boolean) {
    const saved = await commit((draft) => toggleChannelMember(draft, agentId, present)).catch(() => false);
    if (!saved) actionToast.error(t("channel.error.update"));
  }
  async function createTeamAgent(channelId: string, name: string) {
    const created = await window.brewbot.agent.createAgent(
      newAgentInput(
        { name, purpose: "", avatarSeed: crypto.randomUUID(), avatarHue: null, avatarColor: null },
        false,
        true,
      ),
      activeServerId(),
    );
    const joined =
      channel()?.id === channelId && (await commit((draft) => toggleChannelMember(draft, created.id, true)));
    if (!joined) throw new Error(channels.state.error ?? t("channel.error.action"));
  }
  function deleteHistoryAction(channelId: string): (() => Promise<void>) | undefined {
    if (!channels.historyDeletionSupported()) return undefined;
    return () => channels.deleteHistory(channelId);
  }
  const [compactBlocked, setCompactBlocked] = createSignal<string | null>(null);
  let compactSignature = "";
  createEffect(
    () => {
      const current = channel();
      if (!current) return undefined;
      const providers = new Map(agentList().map((agent) => [agent.id, agent.provider]));
      const members = current.members.map((member) => `${member.agentId}:${providers.get(member.agentId) ?? ""}`);
      return { id: current.id, members: members.join(",") };
    },
    (next) => {
      const signature = next ? `${next.id}:${next.members}` : "";
      if (signature === compactSignature) return;
      compactSignature = signature;
      if (!next) return;
      void channels.compactAvailable(next.id).then(
        (available) => {
          if (compactSignature === signature) setCompactBlocked(available ? null : next.id);
        },
        () => {
          if (compactSignature !== signature) return;
          compactSignature = "";
          setCompactBlocked(null);
        },
      );
    },
  );
  const [fields, setFields] = createStore({ name: "", title: "", instructions: "" });
  const [dirty, setDirty] = createStore({ name: false, title: false, instructions: false });
  let lastSignature = "";
  let lastChannelId = "";

  createEffect(
    () => {
      const current = channel();
      return (
        current && {
          id: current.id,
          name: current.name,
          title: current.title,
          instructions: current.instructions,
          revision: current.revision,
        }
      );
    },
    (next) => {
      if (!next) return;
      const signature = JSON.stringify([next.id, next.revision, next.name, next.title, next.instructions]);
      if (signature === lastSignature) return;
      const changed = next.id !== lastChannelId;
      const keep = {
        name: !changed && dirty.name,
        title: !changed && dirty.title,
        instructions: !changed && dirty.instructions,
      };
      lastSignature = signature;
      lastChannelId = next.id;
      if (changed)
        setDirty((state) => {
          state.name = false;
          state.title = false;
          state.instructions = false;
        });
      setFields((state) => {
        if (!keep.name) state.name = next.name;
        if (!keep.title) state.title = next.title;
        if (!keep.instructions) state.instructions = next.instructions;
      });
    },
  );

  const members = () =>
    (channel()?.members ?? []).map((member) => ({
      agentId: member.agentId,
      agent: agentList().find((agent) => agent.id === member.agentId),
    }));
  const available = () =>
    agentList().filter((agent) => !channel()?.members.some((member) => member.agentId === agent.id));

  const [picker, setPicker] = createStore<{ open: boolean; search: string; placement: "bottom-start" | "top-start" }>({
    open: false,
    search: "",
    placement: "bottom-start",
  });
  const matching = () => available().filter((agent) => matchesAgentSearch(agent, picker.search));
  let pickerPanel: HTMLElement | undefined;
  const pickerFades = createScrollFades();
  onSettled(() => pickerFades.stop);
  createEffect(
    () => matching(),
    () => pickerFades.remeasure(),
  );
  let pickerSearch: HTMLInputElement | undefined;
  let pickerTrigger: HTMLButtonElement | undefined;
  function typeIntoSearch(event: KeyboardEvent) {
    const erase = event.key === "Backspace";
    if ((event.key.length !== 1 && !erase) || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    event.stopPropagation();
    setPicker((state) => {
      state.search = erase ? state.search.slice(0, -1) : state.search + event.key;
    });
    pickerSearch?.focus();
  }
  function focusFirstOption(): boolean {
    const option = pickerPanel?.querySelector<HTMLElement>(".channel-member-option");
    option?.focus();
    return option !== null && option !== undefined;
  }
  function addMember(agentId: string) {
    setPickerOpen(false);
    requestAnimationFrame(() => pickerTrigger?.focus());
    void commit((draft) => toggleChannelMember(draft, agentId, true));
  }
  function setPickerOpen(open: boolean) {
    const trigger = pickerTrigger?.getBoundingClientRect();
    setPicker((state) => {
      state.open = open;
      if (!open) state.search = "";
      if (open && trigger)
        state.placement = window.innerHeight - trigger.bottom >= trigger.top ? "bottom-start" : "top-start";
    });
    if (open) requestAnimationFrame(() => pickerSearch?.focus({ preventScroll: true }));
    else pickerFades.stop();
  }

  function draftFrom(current: Channel): ChannelDraft {
    return {
      name: fields.name.trim() || current.name,
      title: fields.title,
      instructions: instructionsTooLong(fields.instructions) ? current.instructions : fields.instructions,
      members: current.members.map((member) => ({ agentId: member.agentId })),
      leadAgentId: current.leadAgentId,
    };
  }

  let saving: Promise<unknown> = Promise.resolve();
  let sent: { channelId: string; draft: ChannelDraft } | null = null;
  function commit(patch?: (draft: ChannelDraft) => void): Promise<boolean> {
    const target = channel();
    if (!target) return Promise.resolve(false);
    const targetId = target.id;
    const captured = draftFrom(target);
    const next = saving
      .catch(() => undefined)
      .then(() => {
        const current = channel();
        const previous = sent?.channelId === targetId ? sent.draft : captured;
        const draft =
          current?.id === targetId
            ? draftFrom(current)
            : {
                ...captured,
                members: previous.members.map((member) => ({ ...member })),
                leadAgentId: previous.leadAgentId,
              };
        patch?.(draft);
        sent = { channelId: targetId, draft };
        return channels.command({
          type: "save",
          operationId: crypto.randomUUID(),
          channelId: targetId,
          draft,
          update: true,
        });
      });
    saving = next;
    return next;
  }

  function saveName(): void {
    const current = channel();
    if (!current) return;
    const value = fields.name.trim() || current.name;
    setFields((state) => {
      state.name = value;
    });
    void commit().then((saved) => {
      if (saved && channel()?.id === current.id && fields.name === value)
        setDirty((state) => {
          state.name = false;
        });
    });
  }

  function saveText(key: "title" | "instructions"): () => void {
    return () => {
      const current = channel();
      if (!current) return;
      const value = fields[key];
      if (key === "instructions" && instructionsTooLong(value)) return;
      void commit().then((saved) => {
        if (saved && channel()?.id === current.id && fields[key] === value)
          setDirty((state) => {
            state[key] = false;
          });
      });
    };
  }

  const browserOptions = createMemo(
    () => ["kind:members", ...(channel()?.members ?? []).map((member) => `agent:${member.agentId}`), "kind:none"],
    {
      equals: (before, after) => before.length === after.length && before.every((item, index) => item === after[index]),
    },
  );
  const browserValue = () => {
    const browser = channel()?.browser;
    if (browser?.kind === "member") return `agent:${browser.agentId}`;
    return `kind:${browser?.kind ?? "members"}`;
  };
  function browserLabel(value: string): string {
    if (value === "kind:members") return t("channel.settings.browserEveryone");
    if (value === "kind:none") return t("channel.settings.browserNone");
    const agentId = value.slice("agent:".length);
    return agentList().find((agent) => agent.id === agentId)?.name ?? t("channel.members.unavailable", { id: agentId });
  }
  function chooseBrowser(value: string | null): void {
    if (!value || value === browserValue()) return;
    const browser: ChannelBrowser =
      value === "kind:members" || value === "kind:none"
        ? { kind: value === "kind:members" ? "members" : "none" }
        : { kind: "member", agentId: value.slice("agent:".length) };
    void commit((draft) => {
      draft.browser = browser;
    });
  }

  const retryLabel = (rule: ChannelRetryRule) => {
    if (rule === "backup") return t("channel.retry.backup");
    if (rule === "lead") return t("channel.retry.lead");
    return t("channel.retry.wait");
  };
  const retrySettings = () => {
    const current = channel();
    return current && channels.retrySettings(current);
  };
  const parallelLimitSettings = () => {
    const current = channel();
    return current && channels.parallelLimitSettings(current);
  };
  const parallelLimitLabel = (limit: number) =>
    limit === CHANNEL_PARALLEL_LIMIT
      ? t("channel.parallel.default", { count: format.number(limit) })
      : format.number(limit);
  const pictureChannel = () => (channels.pictureSupported() ? channel() : undefined);

  async function selectIcon(icon: ChannelIcon): Promise<void> {
    const current = channel();
    if (!current) return;
    const saved = await commit((draft) => {
      draft.icon = icon;
    });
    if (saved && current.imageUrl) await channels.setImage(current.id, null);
  }

  async function resetPicture(): Promise<void> {
    const current = channel();
    if (!current) return;
    const saved =
      !current.icon ||
      (await commit((draft) => {
        draft.icon = null;
      }));
    if (saved && current.imageUrl) await channels.setImage(current.id, null);
  }

  return (
    <div class="channel-editor">
      <Show when={pictureChannel()}>
        {(current) => (
          <ChannelPictureEditor
            members={current().members}
            agents={agentList()}
            icon={current().icon}
            imageUrl={current().imageUrl}
            onSetImage={(image) => channels.setImage(current().id, image)}
            onSelectIcon={selectIcon}
            onReset={resetPicture}
          />
        )}
      </Show>
      <SettingsField label={t("channel.form.nameShort")}>
        <Input
          aria-label={t("channel.form.name")}
          placeholder={t("channel.form.namePlaceholder")}
          maxlength={INPUT_LIMITS.agentName}
          value={fields.name}
          onValueChange={(name) => {
            setFields((state) => {
              state.name = name;
            });
            setDirty((state) => {
              state.name = true;
            });
          }}
          onBlur={saveName}
        />
      </SettingsField>
      <SettingsField label={t("channel.form.title")}>
        <Input
          aria-label={t("channel.form.titleLabel")}
          placeholder={t("channel.form.titlePlaceholder")}
          maxlength={INPUT_LIMITS.agentTitle}
          value={fields.title}
          onValueChange={(title) => {
            setFields((state) => {
              state.title = title;
            });
            setDirty((state) => {
              state.title = true;
            });
          }}
          onBlur={saveText("title")}
        />
      </SettingsField>
      <SettingsField label={t("channel.form.instructions")}>
        <ResizableTextarea
          class="settings-instructions-input"
          rows="4"
          aria-label={t("channel.form.instructionsLabel")}
          resizeLabel={t("channel.form.instructionsResize")}
          placeholder={t("channel.form.instructionsPlaceholder")}
          invalid={instructionsTooLong(fields.instructions)}
          value={fields.instructions}
          onValueChange={(instructions) => {
            setFields((state) => {
              state.instructions = instructions;
            });
            setDirty((state) => {
              state.instructions = true;
            });
          }}
          onBlur={saveText("instructions")}
        />
        <InstructionsLimit text={fields.instructions} />
      </SettingsField>
      <Show when={retrySettings()}>
        {(settings) => (
          <SettingsField label={t("channel.retry.when")}>
            <Select<ChannelRetryRule>
              options={retryRules}
              optionDisabled={(rule) => rule === "lead" && !settings().hasLead}
              value={settings().rule}
              disabled={channels.state.pending}
              onChange={(rule) => {
                if (rule && rule !== settings().rule) void settings().onRule(rule);
              }}
              itemComponent={(item) => <SelectItem item={item.item}>{retryLabel(item.item.rawValue)}</SelectItem>}
            >
              <SelectTrigger aria-label={t("channel.retry.when")}>
                <SelectValue<ChannelRetryRule>>{() => retryLabel(settings().rule)}</SelectValue>
              </SelectTrigger>
              <SelectContent />
            </Select>
            <Show when={settings().rule !== "wait"}>
              <span class="ui-field-limit">{t("channel.retry.cost")}</span>
            </Show>
          </SettingsField>
        )}
      </Show>
      <Show when={parallelLimitSettings()}>
        {(settings) => (
          <SettingsField label={t("channel.parallel.label")}>
            <Select<number>
              options={parallelLimits}
              value={settings().limit}
              disabled={channels.state.pending}
              onChange={(limit) => {
                if (limit && limit !== settings().limit) void settings().onLimit(limit);
              }}
              itemComponent={(item) => (
                <SelectItem item={item.item}>{parallelLimitLabel(item.item.rawValue)}</SelectItem>
              )}
            >
              <SelectTrigger aria-label={t("channel.parallel.label")}>
                <SelectValue<number>>{() => parallelLimitLabel(settings().limit)}</SelectValue>
              </SelectTrigger>
              <SelectContent />
            </Select>
          </SettingsField>
        )}
      </Show>
      <Show when={channels.browserSupported()}>
        <SettingsField label={t("channel.settings.browser")}>
          <Select<string>
            options={browserOptions()}
            value={browserValue()}
            onChange={chooseBrowser}
            disabled={channel()?.archived === true}
            itemComponent={(selectProps) => (
              <SelectItem item={selectProps.item}>{browserLabel(selectProps.item.rawValue)}</SelectItem>
            )}
          >
            <SelectTrigger aria-label={t("channel.settings.browser")}>
              <SelectValue<string>>
                {(state) => {
                  const value = state.selectedOption();
                  return value && browserLabel(value);
                }}
              </SelectValue>
            </SelectTrigger>
            <SelectContent />
          </Select>
        </SettingsField>
      </Show>
      <Show when={channels.isolationSupported()}>
        <SwitchField
          checked={channel()?.isolated === true}
          onChange={(isolated) =>
            void commit((draft) => {
              draft.isolated = isolated;
            })
          }
          label={t("channel.settings.isolated")}
          description={t("channel.settings.isolatedDescription")}
        />
      </Show>
      <Show when={channel()?.archived ? undefined : harness()} keyed>
        {(host) => {
          const autoAccept = createSlpcAutoAccept(host, () => channel()?.id ?? null);
          return (
            <Show when={autoAccept()}>
              {(setting) => (
                <>
                  <SwitchField
                    checked={setting().on}
                    disabled={setting().busy}
                    onChange={setting().onChange}
                    label={t("slpcBoard.autoAccept.label")}
                    description={t("slpcBoard.autoAccept.hint")}
                  />
                  <Show when={setting().error}>
                    {(error) => (
                      <p class="slpc-sheet-error" role="alert">
                        {errorMessage(error(), t("slpcBoard.autoAccept.failed"))}
                      </p>
                    )}
                  </Show>
                </>
              )}
            </Show>
          );
        }}
      </Show>
      <SettingsLinkGroup>
        <Show when={harness() && !channel()?.archived}>
          <SettingsLinkRow
            label={t("slpcBoard.team.label")}
            value={format.number(members().length)}
            onClick={() => setTeamChannelId(channel()?.id ?? null)}
          />
        </Show>
        <SettingsLinkRow
          label={t("channel.settings.memories")}
          value={t("channel.settings.memoryCount", { count: props.memoryCount })}
          onClick={props.onOpenMemories}
        />
        <SettingsLinkRow
          label={t("channel.settings.routines")}
          value={t("channel.settings.routineCount", { count: props.routineCount })}
          onClick={props.onOpenRoutines}
        />
        <Show when={props.folders}>
          {(folders) => <ChannelFoldersRow folders={folders()} onOpen={props.onOpenFolders} />}
        </Show>
      </SettingsLinkGroup>
      <Show when={team()}>
        {(department) => (
          <SlpcPlanDialog title={t("slpcBoard.team.label")} onClose={() => setTeamChannelId(null)}>
            <SlpcDepartments
              department={department()}
              agents={agentList()}
              busy={channels.state.pending}
              stageOpen={toonStageOpen()}
              onStageOpenChange={setToonStageOpen}
              onMember={(agentId, present) => void setTeamMember(agentId, present)}
              onSetRole={(agentId, role) => void chooseHarnessRole(agentId, role)}
              onComplete={() => void completeTeam()}
              onCreateBot={(name) => createTeamAgent(department().id, name)}
            />
          </SlpcPlanDialog>
        )}
      </Show>
      <Show when={channels.contextActionsSupported() && !channel()?.archived && channel()}>
        {(current) => (
          <ChannelContextActions
            channelName={current().name}
            startNewConversation={() => channels.clearContext(current().id)}
            compact={compactBlocked() === current().id ? undefined : () => channels.compactContext(current().id)}
            deleteHistory={deleteHistoryAction(current().id)}
          />
        )}
      </Show>
      <Show when={pluginsAvailable() && channel() && !channel()?.archived ? channel()?.id : null} keyed>
        {(channelId) => (
          <GroupPluginsSettings
            serverId={activeServerId()}
            channelId={channelId}
            memberIds={members().map((entry) => entry.agentId)}
            agentName={(agentId) => agentList().find((agent) => agent.id === agentId)?.name ?? agentId}
            agentProfile={(agentId) => agentList().find((agent) => agent.id === agentId)}
            team={(slpcInstalled) => (
              <Show when={harness() && harnessRoles.loaded() && (slpcInstalled || harnessRoles.roles().length > 0)}>
                <SlpcTeamGap
                  roles={harnessRoles
                    .roles()
                    .filter((role) => members().some((member) => member.agentId === role.agentId))}
                  busy={completing()}
                  onComplete={() => void completeTeam()}
                />
              </Show>
            )}
          />
        )}
      </Show>
      <section class="channel-members" aria-label={t("channel.members.title")}>
        <h3 class="channel-members-title">{t("channel.members.title")}</h3>
        <ItemGroup class="channel-member-list">
          <For each={members()}>
            {(entry) => (
              <ChannelMemberRow
                agent={entry.agent}
                fallbackName={t("channel.members.unavailable", { id: entry.agentId })}
                description={entry.agent ? undefined : roleLabel(entry.agentId)}
                actions={
                  <ItemActions>
                    <Show when={harness() && entry.agent}>
                      {(agent) => (
                        <SlpcRoleSelect
                          agentName={agent().name}
                          value={harnessRoles.roleOf(entry.agentId)}
                          onChange={(role) => void chooseHarnessRole(entry.agentId, role)}
                        />
                      )}
                    </Show>
                    <Show when={entry.agent}>
                      {(agent) => (
                        <Tooltip.Root openDelay={250} closeDelay={75} placement="top" gutter={8}>
                          <Tooltip.Trigger
                            type="button"
                            class={buttonVariants({
                              variant: "ghost",
                              size: "icon-xs",
                              class: "ui-icon-button channel-lead-toggle",
                            })}
                            aria-pressed={channel()?.leadAgentId === entry.agentId ? "true" : "false"}
                            aria-label={
                              channel()?.leadAgentId === entry.agentId
                                ? t("channel.members.isLead", { name: agent().name })
                                : t("channel.members.makeLeadLabel", { name: agent().name })
                            }
                            onClick={() =>
                              void commit((draft) => {
                                draft.leadAgentId = entry.agentId;
                              })
                            }
                          >
                            <Crown aria-hidden="true" />
                          </Tooltip.Trigger>
                          <Tooltip.Portal>
                            <Tooltip.Content class="ui-tooltip">
                              {channel()?.leadAgentId === entry.agentId
                                ? t("channel.members.lead")
                                : t("channel.members.makeLead")}
                            </Tooltip.Content>
                          </Tooltip.Portal>
                        </Tooltip.Root>
                      )}
                    </Show>
                    <Button
                      size="xs"
                      variant="destructive"
                      class="channel-member-remove"
                      aria-label={
                        entry.agent
                          ? t("channel.members.remove", { name: entry.agent.name })
                          : t("channel.members.removeUnavailable", { id: entry.agentId })
                      }
                      onClick={() => void commit((draft) => toggleChannelMember(draft, entry.agentId, false))}
                    >
                      {t("common.remove")}
                    </Button>
                  </ItemActions>
                }
              />
            )}
          </For>
          <Popover.Root
            open={picker.open}
            onOpenChange={setPickerOpen}
            placement={picker.placement}
            flip={false}
            modal={false}
          >
            <Popover.Trigger
              ref={pickerTrigger}
              class={buttonVariants({ variant: "ghost", class: "channel-member-add" })}
              disabled={!available().length}
            >
              <Plus aria-hidden="true" />
              {t("channel.members.add")}
            </Popover.Trigger>
            <Popover.Portal>
              <Popover.Content ref={(element) => (pickerPanel = element)} class="ui-action-menu channel-member-menu">
                <ContentExitMotion panel={() => pickerPanel} />
                <Popover.Title class="sr-only">{t("channel.members.add")}</Popover.Title>
                <label class="search-field channel-member-search">
                  <Search class="channel-search-icon" aria-hidden="true" />
                  <Input
                    ref={(element: HTMLInputElement) => (pickerSearch = element)}
                    type="search"
                    aria-label={t("channel.create.searchAgents")}
                    placeholder={t("channel.create.searchAgents")}
                    value={picker.search}
                    onValueChange={(search) =>
                      setPicker((state) => {
                        state.search = search;
                      })
                    }
                    onKeyDown={(event: KeyboardEvent) => {
                      if (event.key === "ArrowDown" && focusFirstOption()) event.preventDefault();
                    }}
                  />
                </label>
                <Show
                  when={matching().length}
                  fallback={
                    <p class="channel-member-menu-empty" role="status">
                      {t("channel.create.noMatches")}
                    </p>
                  }
                >
                  <Listbox.Root
                    as="div"
                    ref={(element: HTMLElement) => {
                      pickerFades.bind(element);
                      element.addEventListener("keydown", typeIntoSearch, { capture: true });
                    }}
                    class={["channel-member-options", pickerFades.classes()]}
                    onScroll={pickerFades.measure}
                    aria-label={t("channel.members.add")}
                    options={matching()}
                    optionValue="id"
                    optionTextValue="name"
                    selectionMode="single"
                    shouldFocusWrap
                    shouldSelectOnPressUp
                    onChange={(keys) => {
                      const agentId = keys.values().next().value;
                      if (agentId) addMember(agentId);
                    }}
                    renderItem={(item) => (
                      <Listbox.Item item={item} class="channel-member-option">
                        <AgentAvatar agent={item.rawValue} />
                        {item.rawValue.name}
                      </Listbox.Item>
                    )}
                  />
                </Show>
              </Popover.Content>
            </Popover.Portal>
          </Popover.Root>
        </ItemGroup>
        <Show when={!members().length}>
          <p class="channel-members-note">{t("channel.members.empty")}</p>
        </Show>
      </section>
      <Show when={channels.deletionSupported() && channel() && !channel()?.archived}>
        <div class="channel-editor-archive">
          <Button variant="outline" size="sm" onClick={() => setArchiving(true)}>
            {t("slpcBoard.departments.archive")}
          </Button>
        </div>
      </Show>
      <Show when={archiving() && channel()}>
        {(current) => (
          <ConfirmDialog
            open
            tone="default"
            title={t("slpcBoard.departments.archiveTitle", { name: current().name })}
            description={<p>{t("slpcBoard.departments.archiveWarning")}</p>}
            confirmLabel={t("slpcBoard.departments.archive")}
            cancelLabel={t("common.cancel")}
            pending={archiveBusy()}
            error={
              archiveFailure() === undefined ? undefined : errorMessage(archiveFailure(), t("channel.error.delete"))
            }
            onCancel={() => setArchiving(false)}
            onConfirm={() => void archiveChannel(current().id)}
          />
        )}
      </Show>
    </div>
  );
}
