import type { ProjectFolderChoice, ProjectSummary } from "@brewbot/contracts/ipc";
import { ConfirmDialog } from "@brewbot/ui/confirm-dialog";
import type { ProjectSection } from "@brewbot/ui/features/factory/project/FactoryProjectView";
import { columnOf } from "@brewbot/ui/features/factory/project/FactoryProjectView";
import { AddProjectDialog } from "@brewbot/ui/features/factory/projects/AddProjectDialog";
import { FactoryReviewOverlay } from "@brewbot/ui/features/factory/projects/FactoryReviewOverlay";
import type { NeedsYouActions } from "@brewbot/ui/features/factory/projects/NeedsYouPanel";
import {
  type FactoryView,
  ProjectsView,
  type ProjectTaskHit,
  type UnassignedWork,
} from "@brewbot/ui/features/factory/projects/ProjectsView";
import {
  defaultMainBranch,
  folderStep,
  type ProjectFolderStep,
  type ProjectForm,
} from "@brewbot/ui/features/factory/projects/projects-model";
import { slpcCompanyHolder } from "@brewbot/ui/features/slpc-board/SlpcOrgChart";
import { currentText } from "@brewbot/ui/text";
import type { JSX } from "@solidjs/web";
import { createEffect, createMemo, createSignal, Match, onCleanup, onSettled, Show, Switch } from "solid-js";
import { useAgents } from "../agents/agents-context";
import { useChannels } from "../channels/channels-context";
import { channelDraftOf, toggleChannelMember } from "../channels/channels-draft";
import { desktopPluginsHost } from "../plugins/plugins-port";
import { SchedulePanel } from "../schedule/SchedulePanel";
import { useServers } from "../servers/servers-context";
import { desktopSlpcBoardHost } from "../slpc-board/slpc-board-port";
import { appointCompanyRole, shownChief } from "../slpc-board/slpc-company";
import { createSlpcOrgChart } from "../slpc-board/slpc-org-chart";
import { readOrgLayout, writeOrgLayout } from "../slpc-board/slpc-org-layout";
import { useWindowPage } from "../window/window-page-context";
import { FactoryDiagram } from "./diagram/FactoryDiagram";
import { FactoryProjectScreen } from "./FactoryProjectScreen";
import { FactoryReviewScreen } from "./FactoryReviewScreen";
import { FactoryUnassignedScreen } from "./FactoryUnassignedScreen";
import { openFactoryTask, pendingFactoryEntry, takeFactoryEntry } from "./factory-entry";
import { desktopFactoryHost } from "./factory-port";
import { createFactoryProjects } from "./factory-projects";
import { projectCheck } from "./project-check";
import { createSectionMemory } from "./project-sections";

type FactoryScreen =
  | { kind: "list" }
  | { kind: "project"; channelId: string; openTask?: number | undefined }
  | { kind: "review"; channelId: string; itemId: number }
  | { kind: "unassigned"; channelId: string; name: string };

type FactoryDialog = { mode: "add" } | { mode: "attach"; channel: { channelId: string; name: string } };

const EMPTY_FORM: ProjectForm = {
  name: "",
  mainBranch: "",
  mode: "simple",
  memberAgentIds: [],
  leadAgentId: null,
  keepInstructions: true,
};

const rememberedScreen = new Map<string, FactoryScreen>();
const sectionMemory = createSectionMemory();

export interface FactoryPageProps {
  serverId: string;
  criteriaReport: (channelId: string, rootPath: string, onChecked: () => void) => JSX.Element;
}

export function FactoryPage(props: FactoryPageProps) {
  const { t, errorMessage } = currentText();
  const { agentList } = useAgents();
  const channels = useChannels();
  const windowPage = useWindowPage();
  const host = desktopFactoryHost();
  const factory = createFactoryProjects(host, (listener) => desktopSlpcBoardHost(props.serverId).onChanged(listener));
  const [screen, setScreenSignal] = createSignal<FactoryScreen>(
    rememberedScreen.get(props.serverId) ?? { kind: "list" },
  );
  const setScreen = (next: FactoryScreen) => {
    rememberedScreen.set(props.serverId, next);
    setScreenSignal(next);
  };
  const [forward, setForward] = createSignal<FactoryScreen | null>(null);
  const [query, setQuery] = createSignal("");
  const [taskHits, setTaskHits] = createSignal<ProjectTaskHit[] | null>(null);
  const [needsOnly, setNeedsOnly] = createSignal(false);
  const [notice, setNotice] = createSignal<string | undefined>();
  const [dialog, setDialog] = createSignal<FactoryDialog | null>(null);
  const [folder, setFolder] = createSignal<ProjectFolderChoice | null>(null);
  const [step, setStep] = createSignal<ProjectFolderStep>("form");
  const [form, setForm] = createSignal<ProjectForm>(EMPTY_FORM);
  const [useRepoRoot, setUseRepoRoot] = createSignal(false);
  const [busy, setBusy] = createSignal(false);
  const [dialogError, setDialogError] = createSignal<string | undefined>();
  const [removing, setRemoving] = createSignal<ProjectSummary | null>(null);
  const [moveBusy, setMoveBusy] = createSignal(false);
  const [moveError, setMoveError] = createSignal<string | undefined>();

  const projectOf = (channelId: string) => factory.projects().find((project) => project.channelId === channelId);
  const unassignedOf = createMemo(() => {
    const view = screen();
    return view.kind === "unassigned" ? view : null;
  });
  const [unassignedWork, setUnassignedWork] = createSignal<UnassignedWork[]>([]);
  const [unassignedError, setUnassignedError] = createSignal<string | undefined>();
  async function loadUnassigned(): Promise<void> {
    try {
      setUnassignedWork(await host.unassignedWork());
      setUnassignedError(undefined);
    } catch (cause) {
      setUnassignedError(errorMessage(cause, t("factoryProjects.list.error")));
    }
  }
  const loadError = () => factory.overviewError() ?? unassignedError();
  const retryLoad = () => {
    void factory.refreshOverview();
    void loadUnassigned();
  };
  const onUnassignedFocus = () => void loadUnassigned();
  onSettled(() => void loadUnassigned());
  window.addEventListener("focus", onUnassignedFocus);
  onCleanup(() => window.removeEventListener("focus", onUnassignedFocus));
  const channelOf = createMemo(() => {
    const view = screen();
    return view.kind === "list" || view.kind === "unassigned" ? null : view.channelId;
  });
  const reviewOf = createMemo(() => {
    const view = screen();
    return view.kind === "review" ? view : null;
  });
  const attachTarget = createMemo(() => {
    const open = dialog();
    return open?.mode === "attach" ? open.channel : undefined;
  });
  const attachInstructions = () => {
    const target = attachTarget();
    return target ? channels.state.channels.find((item) => item.id === target.channelId)?.instructions : undefined;
  };
  const agentsOf = () => agentList();
  const VIEW_KEY = "brewbot.factory.view";
  const [view, setView] = createSignal<FactoryView>(
    window.localStorage.getItem(VIEW_KEY) === "diagram" ? "diagram" : "cards",
  );
  const chooseView = (next: FactoryView) => {
    if (next !== "schedule") window.localStorage.setItem(VIEW_KEY, next);
    if (next !== "schedule") {
      setScheduleChannelId(null);
      setScheduleBack(null);
    }
    setView(next);
  };
  const { servers } = useServers();
  const hostName = () => servers().find((server) => server.id === props.serverId)?.name ?? t("app.page.serverFallback");
  const [scheduleChannelId, setScheduleChannelId] = createSignal<string | null>(null);
  const [scheduleBack, setScheduleBack] = createSignal<{ screen: FactoryScreen; view: FactoryView } | null>(null);
  function openSchedule(channelId: string | null, back: { screen: FactoryScreen; view: FactoryView } | null): void {
    chooseView("schedule");
    setScheduleChannelId(channelId);
    setScheduleBack(back);
    setScreen({ kind: "list" });
  }
  function leaveSchedule(): void {
    const back = scheduleBack();
    setScheduleChannelId(null);
    setScheduleBack(null);
    if (!back) return;
    chooseView(back.view);
    setScreen(back.screen);
  }
  const scheduleChannel = () => {
    const channelId = scheduleChannelId();
    const project = channelId ? projectOf(channelId) : undefined;
    return project
      ? { id: project.channelId, name: project.name, onClear: () => setScheduleChannelId(null) }
      : undefined;
  };
  const schedule = () => (
    <SchedulePanel
      serverId={props.serverId}
      hostName={hostName()}
      channel={scheduleChannel()}
      onBack={scheduleBack() ? leaveSchedule : undefined}
    />
  );
  const org = createSlpcOrgChart({
    host: desktopSlpcBoardHost(props.serverId),
    groups: () =>
      factory.projects().map((project) => ({
        id: project.channelId,
        name: project.name,
        mode: project.mode,
        memberIds: factory.overviewOf(project.channelId)?.agentIds,
      })),
    agents: () => agentsOf(),
    active: () => view() === "diagram" && screen().kind === "list",
    join: async (channelId, agentId, member = true) => {
      await saveMember(agentId, channelId, member);
      return true;
    },
    createBot: (role) => desktopPluginsHost(props.serverId).createCompanyBot(role),
    appointElsewhere: (role, agentId) => {
      const host = desktopSlpcBoardHost(props.serverId);
      return appointCompanyRole({
        agentId,
        role,
        channels: channels.state.channels,
        exceptChannelId: "",
        roles: (channelId) => host.roles(channelId),
        setRole: (channelId, holder, company) => host.setRole({ channelId, agentId: holder, role: company }),
        save: async (channelId, draft) => {
          await channels.command({ type: "save", operationId: crypto.randomUUID(), channelId, draft, update: true });
          return true;
        },
      });
    },
  });
  const [layout, setLayout] = createSignal(readOrgLayout());
  const supervisorIds = createMemo(() => {
    const map: Record<string, string> = {};
    for (const department of org.departments()) {
      const supervisor = department.roles.find((entry) => entry.role === "supervisor");
      if (supervisor) map[department.id] = supervisor.agentId;
    }
    return map;
  });
  const overviewsNow = () =>
    factory
      .projects()
      .map((project) => factory.overviewOf(project.channelId))
      .filter((entry) => entry !== undefined);
  const taskOf = () => {
    const current = screen();
    return current.kind === "project" ? current.openTask : undefined;
  };
  const diagram = () => (
    <FactoryDiagram
      state={factory.status() === "ready" ? "ready" : factory.status() === "error" ? "error" : "loading"}
      onRetry={() => void factory.reload()}
      projects={factory.projects()}
      overviews={overviewsNow()}
      bots={agentsOf()}
      chiefId={slpcCompanyHolder(org.departments(), "chief") ?? shownChief(agentsOf())?.id ?? null}
      supervisorIds={supervisorIds()}
      positions={layout()}
      onPositions={(positions) => {
        writeOrgLayout(positions);
        setLayout(positions);
      }}
      busy={org.busy() || moveBusy()}
      error={org.error() === undefined ? moveError() : errorMessage(org.error(), t("factoryReview.error.action"))}
      onSetRole={(channelId, agentId, role) => void org.setRole(channelId, agentId, role)}
      onSetCompany={(role, agentId) => void org.setCompany(role, agentId)}
      onSetMember={(channelId, agentId, member) => void org.setMember(channelId, agentId, member)}
      onOpenProject={(channelId) => setScreen({ kind: "project", channelId })}
      onOpenSchedule={(channelId) => openSchedule(channelId, { screen: screen(), view: view() })}
      onOpenSkills={(agentId) => windowPage.openSkills(null, agentId)}
    />
  );
  const [searchError, setSearchError] = createSignal<string | undefined>();
  const [searchTry, setSearchTry] = createSignal(0);
  createEffect(
    () => [query(), searchTry()] as const,
    ([text]) => {
      const needle = text.trim();
      setSearchError(undefined);
      if (needle === "") {
        setTaskHits(null);
        return;
      }
      void desktopSlpcBoardHost(props.serverId)
        .items({ filter: { text: needle }, page: 1 })
        .then(async (page) => {
          const names = new Map(factory.projects().map((project) => [project.channelId, project.name] as const));
          const found = page.items.flatMap((item) => {
            const projectName = item.channelId === null ? undefined : names.get(item.channelId);
            if (item.goal || item.channelId === null || projectName === undefined) return [];
            return [{ item, channelId: item.channelId, projectName }];
          });
          const channels = [...new Set(found.map((hit) => hit.channelId))];
          const activities = new Map(
            await Promise.all(
              channels.map((channelId) =>
                host.activity({ channelId }).then(
                  (activity) => [channelId, activity] as const,
                  () => [channelId, null] as const,
                ),
              ),
            ),
          );
          if (query().trim() !== needle) return;
          setTaskHits(
            found.slice(0, 20).map(({ item, channelId, projectName }) => {
              const activity = activities.get(channelId) ?? null;
              const progress = activity?.tasks.find((entry) => entry.itemId === item.id);
              return {
                channelId,
                id: item.id,
                title: item.title,
                projectName,
                column: activity === null ? null : columnOf(item, progress),
              };
            }),
          );
        })
        .catch((cause) => {
          setTaskHits(null);
          setSearchError(errorMessage(cause, t("factoryProjects.list.error")));
        });
    },
  );
  createEffect(pendingFactoryEntry, (entry) => {
    if (!entry) return;
    takeFactoryEntry();
    if (entry.kind === "list") {
      chooseView(entry.view);
      setScreen({ kind: "list" });
    } else if (entry.kind === "schedule") {
      openSchedule(entry.channelId ?? null, entry.channelId ? { screen: screen(), view: view() } : null);
    } else {
      setScreen({ kind: "project", channelId: entry.channelId, openTask: entry.taskId });
    }
  });
  const unassigned = createMemo(() => {
    const projects = factory.projects();
    if (projects.length === 0 || !projects.every((project) => factory.overviewOf(project.channelId))) return [];
    const placed = new Set(projects.flatMap((project) => factory.overviewOf(project.channelId)?.agentIds ?? []));
    return agentsOf().filter((agent) => !placed.has(agent.id));
  });
  let moving = false;
  let dialogOpener: HTMLElement | null = null;
  const moveTo = (next: FactoryScreen, leaving?: FactoryScreen) => {
    moving = true;
    if (leaving) setForward(leaving);
    setScreen(next);
  };
  createEffect(screen, () => {
    if (!moving) setForward(null);
    moving = false;
  });
  const [sectionVersion, setSectionVersion] = createSignal(0);
  let sheetClose: (() => boolean) | null = null;
  const sectionOf = (channelId: string): ProjectSection => {
    sectionVersion();
    return sectionMemory.of(channelId);
  };
  const changeSection = (channelId: string, next: ProjectSection) => {
    sectionMemory.set(channelId, next);
    setSectionVersion((value) => value + 1);
  };
  const needsActions: NeedsYouActions = {
    review: (channelId, itemId) => setScreen({ kind: "review", channelId, itemId }),
    open: (channelId, itemId) => openFactoryTask(channelId, itemId),
    resume: async (channelId, itemId) => {
      await host.resumeTask({ channelId, itemId });
      void factory.refreshOverview();
    },
    openPlan: (channelId) => {
      changeSection(channelId, "plan");
      setScreen({ kind: "project", channelId });
    },
    approve: async (channelId, shown) => {
      // The updatedAt of the shown title makes the host refuse a task that changed since.
      const items = shown.map(({ itemId, updatedAt }) => ({ itemId, updatedAt }));
      const result = await desktopSlpcBoardHost(props.serverId).approve({ channelId, items });
      void factory.refreshOverview();
      const failed = result.items.find((outcome) => outcome.error !== null);
      if (failed?.error) throw new Error(currentText().sourceText(failed.error));
    },
  };
  const [leftSection, setLeftSection] = createSignal<{ channelId: string; section: ProjectSection } | null>(null);
  createEffect(screen, (current) => {
    const left = leftSection();
    if (left && (current.kind !== "project" || current.channelId !== left.channelId)) setLeftSection(null);
  });
  createEffect(
    () => ({ view: screen(), next: forward(), left: leftSection() }),
    ({ view, next, left }) => {
      const name = t("factoryProjects.page.title");
      if (view.kind === "list") windowPage.setFactoryBack(null);
      else if (view.kind === "project")
        windowPage.setFactoryBack({
          name,
          back: () => {
            if (sheetClose?.()) return;
            const current = sectionOf(view.channelId);
            if (current === "work") return moveTo({ kind: "list" }, view);
            setLeftSection({ channelId: view.channelId, section: current });
            changeSection(view.channelId, "work");
          },
        });
      else if (view.kind === "unassigned")
        windowPage.setFactoryBack({ name, back: () => moveTo({ kind: "list" }, view) });
      else
        windowPage.setFactoryBack({
          name,
          back: () => moveTo({ kind: "project", channelId: view.channelId }, view),
        });
      const sectionForward =
        view.kind === "project" && left?.channelId === view.channelId
          ? {
              name,
              forward: () => {
                setLeftSection(null);
                changeSection(left.channelId, left.section);
              },
            }
          : null;
      windowPage.setFactoryForward(
        sectionForward ??
          (next === null
            ? null
            : {
                name,
                forward: () => {
                  setForward(null);
                  moveTo(next);
                },
              }),
      );
    },
  );
  createEffect(
    () => ({
      channel: channelOf(),
      status: factory.status(),
      found: channelOf() ? projectOf(channelOf() ?? "") : undefined,
    }),
    ({ channel, status, found }) => {
      if (channel && status === "ready" && !found) setScreen({ kind: "list" });
    },
  );

  function closeDialog() {
    const opener = dialogOpener;
    dialogOpener = null;
    setDialog(null);
    setFolder(null);
    requestAnimationFrame(() => {
      if (opener?.isConnected) opener.focus();
    });
  }

  function openFolder(next: FactoryDialog, picked: ProjectFolderChoice) {
    setDialog(next);
    setFolder(picked);
    setStep(folderStep(picked.git));
    setUseRepoRoot(false);
    setBusy(false);
    setDialogError(undefined);
    setForm(
      next.mode === "add"
        ? { ...EMPTY_FORM, name: picked.suggestedName, mainBranch: defaultMainBranch(picked) }
        : { ...EMPTY_FORM, name: next.channel.name, mainBranch: defaultMainBranch(picked) },
    );
  }

  async function pickFolder(next: FactoryDialog): Promise<void> {
    setNotice(undefined);
    dialogOpener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    try {
      const picked = await host.chooseFolder();
      if (picked) openFolder(next, picked);
    } catch (cause) {
      setNotice(errorMessage(cause, t("factoryReview.error.action")));
    }
  }

  async function runStep(action: () => Promise<void>): Promise<void> {
    setBusy(true);
    setDialogError(undefined);
    try {
      await action();
    } catch (cause) {
      setDialogError(errorMessage(cause, t("factoryReview.error.action")));
    } finally {
      setBusy(false);
    }
  }

  function initFolder() {
    const choice = folder();
    if (!choice) return;
    void runStep(async () => {
      const next = await host.initFolder({ token: choice.token });
      setFolder(next);
      setStep(folderStep(next.git));
      setForm((value) => ({ ...value, mainBranch: defaultMainBranch(next) }));
    });
  }

  function useRoot() {
    const choice = folder();
    if (!choice) return;
    setUseRepoRoot(true);
    setStep("form");
    setForm((value) => ({ ...value, mainBranch: defaultMainBranch(choice) }));
  }

  function submit() {
    const choice = folder();
    const target = dialog();
    const value = form();
    if (!choice || !target) return;
    void runStep(async () => {
      if (target.mode === "attach") {
        await host.attachFolder({
          token: choice.token,
          channelId: target.channel.channelId,
          mainBranch: value.mainBranch.trim(),
          mode: value.mode,
          useRepoRoot: useRepoRoot(),
          keepInstructions: value.keepInstructions,
        });
        await factory.reload();
        void loadUnassigned();
        closeDialog();
        return;
      }
      if (value.leadAgentId === null) return;
      const created = await host.create({
        token: choice.token,
        name: value.name.trim(),
        mainBranch: value.mainBranch.trim(),
        mode: value.mode,
        memberAgentIds: value.memberAgentIds,
        leadAgentId: value.leadAgentId,
        useRepoRoot: useRepoRoot(),
      });
      await factory.reload();
      void factory.refreshOverview();
      closeDialog();
      setCheckSuggest({ channelId: created.channelId, note: null });
      setScreen({ kind: "project", channelId: created.channelId });
    });
  }

  const [checkSuggest, setCheckSuggest] = createSignal<{ channelId: string; note: string | null } | null>(null);
  const suggestionFor = (channelId: string) => {
    const current = checkSuggest();
    if (!current || current.channelId !== channelId) return null;
    return {
      note: current.note,
      onRun: () => void runSuggestedCheck(channelId),
      onDismiss: () => setCheckSuggest(null),
    };
  };
  async function runSuggestedCheck(channelId: string): Promise<void> {
    const check = projectCheck(channelId);
    setCheckSuggest({ channelId, note: t("factoryProjects.check.running") });
    const view = await check.run(() => void factory.refreshOverview());
    if (!view) {
      setCheckSuggest({ channelId, note: check.error() ?? t("factoryProjects.check.failed") });
      return;
    }
    const problems = view.report.findings.filter((finding) => finding.level === "problem").length;
    setCheckSuggest({ channelId, note: t("factoryProjects.check.done", { count: problems }) });
  }

  async function saveMember(agentId: string, channelId: string, present: boolean): Promise<void> {
    const channel = channels.state.channels.find((candidate) => candidate.id === channelId);
    if (!channel) throw new Error(t("factoryReview.error.action"));
    const draft = channelDraftOf(channel);
    toggleChannelMember(draft, agentId, present);
    await channels.command({ type: "save", operationId: crypto.randomUUID(), channelId, draft, update: true });
    await factory.refreshOverview();
  }

  async function setMember(agentId: string, channelId: string, present: boolean): Promise<void> {
    setMoveBusy(true);
    setMoveError(undefined);
    try {
      await saveMember(agentId, channelId, present);
    } catch (cause) {
      setMoveError(errorMessage(cause, t("factoryReview.error.action")));
    } finally {
      setMoveBusy(false);
    }
  }

  async function remove(): Promise<void> {
    const target = removing();
    if (!target) return;
    try {
      await host.archive({ channelId: target.channelId });
      setScreen({ kind: "list" });
      await factory.reload();
      void factory.refreshOverview();
    } catch (cause) {
      setNotice(errorMessage(cause, t("factoryReview.error.action")));
    } finally {
      setRemoving(null);
    }
  }

  return (
    <div class="factory-stage">
      <Switch>
        <Match when={screen().kind === "list"}>
          <ProjectsView
            projects={factory.projects()}
            status={factory.status()}
            error={factory.error()}
            loadError={loadError()}
            onRetryLoad={retryLoad}
            searchError={searchError()}
            onRetrySearch={() => setSearchTry((count) => count + 1)}
            notice={notice()}
            query={query()}
            onQuery={setQuery}
            taskHits={taskHits()}
            onOpenTask={(channelId, itemId) => openFactoryTask(channelId, itemId)}
            needsActions={needsActions}
            needsOnly={needsOnly()}
            onNeedsOnly={setNeedsOnly}
            overviewOf={factory.overviewOf}
            agents={agentsOf()}
            unassigned={unassigned()}
            moveBusy={moveBusy()}
            moveError={moveError()}
            onMoveBot={(agentId, channelId) => void setMember(agentId, channelId, true)}
            onOpen={(channelId) => setScreen({ kind: "project", channelId })}
            onSchedule={(channelId) => openSchedule(channelId, { screen: screen(), view: view() })}
            onAdd={() => void pickFolder({ mode: "add" })}
            unassignedWork={unassignedWork()}
            onOpenUnassigned={(work) => setScreen({ kind: "unassigned", channelId: work.channelId, name: work.name })}
            onAttachUnassigned={(work) =>
              void pickFolder({ mode: "attach", channel: { channelId: work.channelId, name: work.name } })
            }
            view={view()}
            onView={chooseView}
            diagram={diagram()}
            schedule={schedule()}
            onRetry={() => void factory.reload()}
            onReattach={(channelId) => {
              const project = projectOf(channelId);
              if (project)
                void pickFolder({ mode: "attach", channel: { channelId: project.channelId, name: project.name } });
            }}
          />
        </Match>
        <Match when={unassignedOf()}>
          {(work) => (
            <FactoryUnassignedScreen
              serverId={props.serverId}
              channelId={work().channelId}
              name={work().name}
              onBack={() => setScreen({ kind: "list" })}
              onAttach={() =>
                void pickFolder({ mode: "attach", channel: { channelId: work().channelId, name: work().name } })
              }
            />
          )}
        </Match>
        <Match when={channelOf()}>
          {(channelId) => (
            <FactoryProjectScreen
              serverId={props.serverId}
              host={host}
              channelId={channelId()}
              project={projectOf(channelId())}
              overview={factory.overviewOf(channelId())}
              agents={agentsOf()}
              openTask={taskOf()}
              criteriaReport={(channelId, rootPath) =>
                props.criteriaReport(channelId, rootPath, () => void factory.refreshOverview())
              }
              rerunCheck={(channelId) => void runSuggestedCheck(channelId)}
              suggestion={suggestionFor(channelId())}
              notice={notice()}
              onBack={() => setScreen({ kind: "list" })}
              onOpenSchedule={(channel) => openSchedule(channel, { screen: screen(), view: view() })}
              onOpenSkills={(agentId) => windowPage.openSkills(null, agentId)}
              registerSheetClose={(close) => {
                sheetClose = close;
              }}
              section={sectionOf(channelId())}
              onSectionChange={(next) => {
                setLeftSection(null);
                changeSection(channelId(), next);
              }}
              onOpenReview={(itemId) => setScreen({ kind: "review", channelId: channelId(), itemId })}
              onRemove={() => {
                const project = projectOf(channelId());
                if (project) setRemoving(project);
              }}
              onUpdated={() => {
                void factory.reload();
                void factory.refreshOverview();
              }}
            />
          )}
        </Match>
      </Switch>
      <Show when={reviewOf()} keyed>
        {(review) => (
          <FactoryReviewOverlay
            label={t("factoryProjects.review.label")}
            onClose={() => setScreen({ kind: "project", channelId: review.channelId })}
          >
            <FactoryReviewScreen
              host={host}
              channelId={review.channelId}
              itemId={review.itemId}
              agents={agentsOf()}
              onBack={() => setScreen({ kind: "project", channelId: review.channelId })}
            />
          </FactoryReviewOverlay>
        )}
      </Show>
      <Show when={dialog() && folder()}>
        {(choice) => (
          <AddProjectDialog
            mode={attachTarget() ? "attach" : "add"}
            projectName={attachTarget()?.name}
            folder={choice()}
            step={step()}
            agents={agentsOf()}
            form={form()}
            instructions={attachInstructions()}
            busy={busy()}
            error={dialogError()}
            onForm={(patch) => setForm((value) => ({ ...value, ...patch }))}
            onInit={initFolder}
            onUseRoot={useRoot}
            onSubmit={submit}
            onClose={closeDialog}
          />
        )}
      </Show>
      <ConfirmDialog
        open={removing() !== null}
        tone="destructive"
        title={t("factoryProjects.archive.title", { name: removing()?.name ?? "" })}
        description={t("factoryProjects.archive.description")}
        confirmLabel={t("factoryProjects.archive.confirm")}
        onCancel={() => setRemoving(null)}
        onConfirm={remove}
      />
    </div>
  );
}
