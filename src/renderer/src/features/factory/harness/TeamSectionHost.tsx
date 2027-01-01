import type {
  ProjectActivity,
  ProjectSummary,
  ProjectTaskProgress,
  SlpcChannelRole,
  SlpcListItem,
  SlpcRole,
} from "@brewbot/contracts/ipc";
import { missingSlpcRoles } from "@brewbot/contracts/ipc";
import {
  type TeamAgent,
  type TeamBot,
  TeamSection,
  type TeamThread,
} from "@brewbot/ui/features/factory/harness/TeamSection";
import { currentText } from "@brewbot/ui/text";
import { createSignal, onCleanup, onSettled } from "solid-js";
import { useAgents } from "../../agents/agents-context";
import { useChannels } from "../../channels/channels-context";
import { channelDraftOf, toggleChannelMember } from "../../channels/channels-draft";
import { desktopSlpcBoardHost } from "../../slpc-board/slpc-board-port";
import { desktopFactoryHost } from "../factory-port";
import { isOpenItem, projectItems } from "./harness-project-data";

export interface TeamSectionHostProps {
  serverId: string;
  project: ProjectSummary;
  onOpenTask: (itemId: number) => void;
  onOpenSkills?: ((agentId: string) => void) | undefined;
}

const THREAD_STEPS: readonly ProjectTaskProgress["step"][] = ["starting", "working", "inReview", "blocked", "stopped"];

export function TeamSectionHost(props: TeamSectionHostProps) {
  const { errorMessage, t } = currentText();
  const { agentList } = useAgents();
  const channels = useChannels();
  const slpc = desktopSlpcBoardHost(props.serverId);
  const factory = desktopFactoryHost();
  const channelId = props.project.channelId;
  const [bots, setBots] = createSignal<TeamBot[]>([]);
  const [roles, setRoles] = createSignal<SlpcChannelRole[]>([]);
  const [running, setRunning] = createSignal(0);
  const [loading, setLoading] = createSignal(true);
  const [busy, setBusy] = createSignal(false);
  const [loadError, setLoadError] = createSignal<string | undefined>();
  const [actionError, setActionError] = createSignal<string | undefined>();
  let alive = true;
  let request = 0;

  const [memberIds, setMemberIds] = createSignal<string[]>([]);
  const toAgents = (ids: readonly string[]): TeamAgent[] => {
    const profiles = agentList();
    return ids.map((id) => {
      const profile = profiles.find((agent) => agent.id === id);
      return profile ?? { id, name: id, avatarSeed: id, avatarHue: null, avatarColor: null, avatarUrl: null };
    });
  };

  async function load(): Promise<void> {
    const mine = ++request;
    try {
      const [items, activity, currentRoles, overviews] = await Promise.all([
        projectItems(slpc, channelId),
        factory.activity({ channelId }),
        slpc.roles(channelId),
        factory.overview(),
      ]);
      if (!alive || mine !== request) return;
      const overview = overviews.find((entry) => entry.channelId === channelId);
      const lead = overview?.leadAgentId ?? null;
      const ids = [...(overview?.agentIds ?? [])];
      if (lead !== null && !ids.includes(lead)) ids.push(lead);
      setMemberIds(ids);
      setBots(botsOf(toAgents(ids), items, activity, currentRoles, lead));
      setRoles(currentRoles);
      setRunning(activity.running);
      setLoadError(undefined);
    } catch (cause) {
      if (alive && mine === request) setLoadError(errorMessage(cause, t("factoryTeam.error")));
    } finally {
      if (alive && mine === request) setLoading(false);
    }
  }

  async function change(work: () => Promise<void>): Promise<void> {
    if (busy()) return;
    setBusy(true);
    setActionError(undefined);
    try {
      await work();
    } catch (cause) {
      setActionError(errorMessage(cause, t("factoryTeam.error")));
    } finally {
      if (alive) setBusy(false);
      void load();
    }
  }

  async function saveMembers(agentId: string, present: boolean, lead: boolean): Promise<void> {
    const channel = channels.state.channels.find((entry) => entry.id === channelId);
    if (!channel) throw new Error(t("factoryTeam.error"));
    const draft = channelDraftOf(channel);
    toggleChannelMember(draft, agentId, present);
    if (lead && present) draft.leadAgentId = agentId;
    const saved = await channels.command({
      type: "save",
      operationId: crypto.randomUUID(),
      channelId,
      draft,
      update: true,
    });
    if (!saved) throw new Error(channels.state.error ?? t("factoryTeam.error"));
  }

  async function addBot(agentId: string): Promise<void> {
    await saveMembers(agentId, true, false);
    if (props.project.mode !== "slpc") return;
    const role = missingSlpcRoles(roles()).find((entry) => entry !== "supervisor") ?? "peer";
    await slpc.setRole({ channelId, agentId, role });
  }

  async function setMain(agentId: string): Promise<void> {
    await saveMembers(agentId, true, true);
    if (props.project.mode === "slpc") await slpc.setRole({ channelId, agentId, role: "lead" });
  }

  onSettled(() => void load());
  const stopChanged = slpc.onChanged(() => void load());
  const onFocus = () => void load();
  window.addEventListener("focus", onFocus);
  onCleanup(() => {
    alive = false;
    stopChanged();
    window.removeEventListener("focus", onFocus);
  });

  const candidates = () => {
    const ids = new Set(memberIds());
    return agentList().filter((agent) => !ids.has(agent.id));
  };

  return (
    <TeamSection
      projectName={props.project.name}
      threadLimit={props.project.threadLimit}
      running={running()}
      bots={bots()}
      candidates={candidates()}
      loading={loading()}
      busy={busy()}
      error={actionError() ?? loadError()}
      onAddBot={(agentId) => void change(() => addBot(agentId))}
      onRemoveBot={(agentId) => void change(() => saveMembers(agentId, false, false))}
      onSetMain={(agentId) => void change(() => setMain(agentId))}
      onOpenTask={props.onOpenTask}
      onStopTask={(itemId) => void change(() => factory.stopTask({ channelId, itemId }))}
      onOpenSkills={props.onOpenSkills}
    />
  );
}

function botsOf(
  agents: readonly TeamAgent[],
  items: readonly SlpcListItem[],
  activity: ProjectActivity,
  roles: readonly SlpcChannelRole[],
  leadId: string | null,
): TeamBot[] {
  const steps = new Map(activity.tasks.map((entry) => [entry.itemId, entry] as const));
  return agents.map((agent) => {
    const held = items.filter((item) => item.assigneeAgentId === agent.id && isOpenItem(item));
    const threads: TeamThread[] = held
      .filter((item) => THREAD_STEPS.includes(steps.get(item.id)?.step ?? "queued"))
      .map((item) => ({ itemId: item.id, title: item.title, step: steps.get(item.id)?.step ?? "queued" }));
    const role: SlpcRole | null = roles.find((entry) => entry.agentId === agent.id)?.role ?? null;
    return {
      agent,
      role,
      main: agent.id === leadId,
      tasks: held.map((item) => ({ itemId: item.id, title: item.title })),
      threads,
    };
  });
}
