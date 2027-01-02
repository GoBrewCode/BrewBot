import type {
  ProjectActivity,
  ProjectOverview,
  ProjectSummary,
  ProjectUpdateInput,
  SlpcNewGoalInput,
} from "@brewbot/contracts/ipc";
import { Button, SwitchField } from "@brewbot/ui";
import type { AgentProfile } from "@brewbot/ui/data";
import {
  FactoryProjectView,
  type ProjectSection,
  type ProjectSectionCounts,
} from "@brewbot/ui/features/factory/project/FactoryProjectView";
import { ProjectSettingsForm } from "@brewbot/ui/features/factory/projects/ProjectSettingsDialog";
import { SlpcIntakeDialog } from "@brewbot/ui/features/slpc-board/SlpcIntakeDialog";
import { SlpcNewGoalDialog } from "@brewbot/ui/features/slpc-board/SlpcNewGoalDialog";
import { SlpcSheet } from "@brewbot/ui/features/slpc-board/SlpcSheet";
import { EMPTY_SLPC_FILTER, type SlpcBoardAgent } from "@brewbot/ui/features/slpc-board/slpc-board-model";
import { currentText } from "@brewbot/ui/text";
import type { JSX } from "@solidjs/web";
import { createMemo, createSignal, For, onCleanup, onSettled, Show } from "solid-js";
import { useNavigation } from "../../providers/navigation";
import { useChannels } from "../channels/channels-context";
import { createSlpcAutoAccept } from "../slpc-board/slpc-auto-accept";
import { createSlpcBoardController } from "../slpc-board/slpc-board-controller";
import { desktopSlpcBoardHost } from "../slpc-board/slpc-board-port";
import { openGroupTask } from "../slpc-board/slpc-open-task";
import { useWindowPage } from "../window/window-page-context";
import type { FactoryHost } from "./factory-port";
import { DocsSectionHost } from "./harness/DocsSectionHost";
import { HistorySectionHost } from "./harness/HistorySectionHost";
import { PlanSectionHost } from "./harness/PlanSectionHost";
import { RulesSectionHost } from "./harness/RulesSectionHost";
import { TeamSectionHost } from "./harness/TeamSectionHost";
import { projectCheck } from "./project-check";

const AUTOPILOT_HOURS = [1, 2, 4, 8] as const;
const OPEN_LAYERS = ["dialog", "alertdialog", "menu"].map((role) => `[role=${role}]`).join(", ");

export interface FactoryProjectScreenProps {
  serverId: string;
  host: FactoryHost;
  channelId: string;
  suggestion?: { note: string | null; onRun: () => void; onDismiss: () => void } | null;
  notice?: string | undefined;
  rerunCheck: (channelId: string) => void;
  openTask?: number | undefined;
  project: ProjectSummary | undefined;
  overview: ProjectOverview | undefined;
  agents: readonly AgentProfile[];
  criteriaReport: (channelId: string, rootPath: string) => JSX.Element;
  onBack: () => void;
  onOpenSchedule: (channelId: string) => void;
  onOpenReview: (itemId: number) => void;
  onRemove: () => void;
  onUpdated: () => void;
  registerSheetClose: (close: (() => boolean) | null) => void;
  onOpenSkills?: ((agentId: string) => void) | undefined;
  section: ProjectSection;
  onSectionChange: (section: ProjectSection) => void;
}

export function FactoryProjectScreen(props: FactoryProjectScreenProps) {
  const { errorMessage, format, t } = currentText();
  const channelId = props.channelId;
  const autoAccept = createSlpcAutoAccept(desktopSlpcBoardHost(props.serverId), () => props.channelId);
  const board = createSlpcBoardController(
    desktopSlpcBoardHost(props.serverId),
    { ...EMPTY_SLPC_FILTER, channelId },
    { allPages: true },
  );
  const slpcHost = desktopSlpcBoardHost(props.serverId);
  const [activity, setActivity] = createSignal<ProjectActivity | null>(null);
  const [activityError, setActivityError] = createSignal<string | undefined>();
  const channels = useChannels();
  const windowPage = useWindowPage();
  const { focusChannelMessage } = useNavigation();
  const [intakeOpen, setIntakeOpen] = createSignal(false);
  const [goalOpen, setGoalOpen] = createSignal(false);
  let goalOpener: HTMLElement | null = null;
  function openGoal(): void {
    goalOpener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setGoalOpen(true);
  }
  function closeGoal(): void {
    setGoalOpen(false);
    queueMicrotask(() => {
      if (goalOpener?.isConnected) goalOpener.focus();
    });
  }
  const [goalBusy, setGoalBusy] = createSignal(false);
  const [goalError, setGoalError] = createSignal<unknown>();
  const [settingsBusy, setSettingsBusy] = createSignal(false);
  const [settingsError, setSettingsError] = createSignal<string | undefined>();
  let alive = true;
  let activityRequest = 0;

  async function loadActivity(): Promise<void> {
    if (!channelId) return;
    const request = ++activityRequest;
    try {
      const next = await props.host.activity({ channelId });
      if (alive && request === activityRequest) {
        setActivity(next);
        setActivityError(undefined);
      }
    } catch (cause) {
      if (alive && request === activityRequest) setActivityError(errorMessage(cause, t("factoryProjects.list.error")));
    }
  }

  function refresh(): void {
    void loadActivity();
    void board.reload();
  }

  onSettled(() => void loadActivity());
  onSettled(() => {
    if (props.openTask !== undefined) board.select(props.openTask);
  });
  const onFocus = () => refresh();
  window.addEventListener("focus", onFocus);
  const stopChanged = slpcHost.onChanged(() => void loadActivity());
  props.registerSheetClose(() => {
    if (board.detail() === null) return false;
    board.select(null);
    return true;
  });
  onCleanup(() => {
    alive = false;
    window.removeEventListener("focus", onFocus);
    stopChanged();
    props.registerSheetClose(null);
    board.dispose();
  });

  const [taskError, setTaskError] = createSignal<string | undefined>();
  async function taskAction(itemId: number, action: "stopTask" | "resumeTask"): Promise<void> {
    setTaskError(undefined);
    try {
      await props.host[action]({ channelId, itemId });
      void board.reload();
    } catch (cause) {
      setTaskError(errorMessage(cause, t("factoryReview.error.action")));
    }
  }

  const bots = (): SlpcBoardAgent[] => [...props.agents];
  const parents = () =>
    board.items().map(({ id, title, type, channelId: itemChannel }) => ({ id, title, type, channelId: itemChannel }));
  const members = () => {
    const ids = props.overview?.agentIds ?? [];
    return props.agents.filter((agent) => ids.includes(agent.id));
  };
  const groups = () => (props.project ? [{ id: channelId, name: props.project.name }] : []);

  async function submitGoal(input: SlpcNewGoalInput): Promise<void> {
    setGoalBusy(true);
    setGoalError(undefined);
    try {
      await slpcHost.newGoal(input);
      closeGoal();
      void board.reload();
    } catch (cause) {
      setGoalError(cause);
    } finally {
      setGoalBusy(false);
    }
  }

  async function saveSettings(patch: ProjectUpdateInput): Promise<void> {
    setSettingsBusy(true);
    setSettingsError(undefined);
    try {
      await props.host.update(patch);
      props.onUpdated();
    } catch (cause) {
      setSettingsError(errorMessage(cause, t("factoryReview.error.action")));
    } finally {
      setSettingsBusy(false);
    }
  }

  const counts = (): ProjectSectionCounts => ({
    plan: activity()?.plan.length ?? null,
    checksMet: props.overview?.criteria?.met ?? null,
    checksTotal: props.overview?.criteria?.total ?? null,
    team: members().length,
  });
  const sections = createMemo(() => {
    const project = props.project;
    if (!project) return {};
    return {
      plan: (
        <PlanSectionHost
          serverId={props.serverId}
          project={project}
          onOpenTask={(itemId) => board.select(itemId)}
          onNewGoal={() => {
            setGoalError(undefined);
            openGoal();
          }}
        />
      ),
      rules: (
        <RulesSectionHost serverId={props.serverId} project={project} onOpenTask={(itemId) => board.select(itemId)} />
      ),
      docs: <DocsSectionHost project={project} onImported={refresh} />,
      team: (
        <TeamSectionHost
          serverId={props.serverId}
          project={project}
          onOpenTask={(itemId) => board.select(itemId)}
          onOpenSkills={props.onOpenSkills}
        />
      ),
      history: (
        <HistorySectionHost serverId={props.serverId} project={project} onOpenTask={(itemId) => board.select(itemId)} />
      ),
      checks: props.criteriaReport(channelId, project.rootPath),
      settings: (
        <>
          <Show when={autoAccept()}>
            {(setting) => (
              <div class="fp-auto-accept">
                <SwitchField
                  checked={setting().on}
                  disabled={setting().busy}
                  onChange={setting().onChange}
                  label={t("slpcBoard.autoAccept.label")}
                  description={t("factoryProject.autoAccept.hint")}
                />
                <fieldset class="fp-autopilot">
                  <legend>{t("factoryProject.autopilot.label")}</legend>
                  <p>{t("factoryProject.autopilot.hint")}</p>
                  <div class="fp-autopilot-hours">
                    <For each={AUTOPILOT_HOURS}>
                      {(hours) => (
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={setting().busy}
                          onClick={() => setting().onAutopilot(hours)}
                        >
                          {t("factoryProject.autopilot.hours", { count: hours })}
                        </Button>
                      )}
                    </For>
                  </div>
                </fieldset>
                <Show when={setting().error}>
                  {(error) => (
                    <p class="slpc-sheet-error" role="alert">
                      {errorMessage(error(), t("slpcBoard.autoAccept.failed"))}
                    </p>
                  )}
                </Show>
              </div>
            )}
          </Show>
          <ProjectSettingsForm
            project={project}
            busy={settingsBusy()}
            error={settingsError()}
            onSave={(patch) => void saveSettings(patch)}
            onRemove={() => props.onRemove()}
          />
        </>
      ),
    };
  });

  function openSheet(itemId: number) {
    board.select(itemId);
  }

  function closeSheet() {
    const itemId = board.detail()?.item.id ?? null;
    board.select(null);
    if (itemId !== null)
      requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-task-id="${itemId}"]`)?.focus());
  }

  const escapeClosesSheet = (event: KeyboardEvent) => {
    if (event.key !== "Escape" || event.defaultPrevented || !board.detail()) return;
    if (document.querySelector(OPEN_LAYERS) !== null) return;
    closeSheet();
  };
  window.addEventListener("keydown", escapeClosesSheet, true);
  onCleanup(() => window.removeEventListener("keydown", escapeClosesSheet, true));

  return (
    <>
      <div class="fp-split">
        <div class="fp-split-main">
          <FactoryProjectView
            project={props.project ?? null}
            activity={activity()}
            tasks={board.items()}
            bots={bots()}
            members={members()}
            status={board.status()}
            error={board.error() ?? activityError() ?? taskError()}
            section={props.section}
            onSectionChange={props.onSectionChange}
            counts={counts()}
            sections={sections()}
            checkRunning={projectCheck(channelId).busy()}
            notice={
              props.notice !== undefined || props.suggestion || autoAccept()?.autopilotUntil ? (
                <>
                  <Show when={autoAccept()?.autopilotUntil}>
                    {(until) => (
                      <div class="factory-check-suggestion" role="status">
                        <span>
                          {t("factoryProject.autopilot.on", {
                            time: format.date(new Date(until()), {
                              weekday: "short",
                              hour: "numeric",
                              minute: "2-digit",
                            }),
                          })}
                        </span>
                        <Button size="xs" disabled={autoAccept()?.busy} onClick={() => autoAccept()?.onAutopilot(null)}>
                          {t("factoryProject.autopilot.stop")}
                        </Button>
                      </div>
                    )}
                  </Show>
                  <Show when={props.notice}>
                    {(message) => (
                      <p class="factory-notice" role="alert">
                        {message()}
                      </p>
                    )}
                  </Show>
                  <Show when={props.suggestion}>
                    {(suggestion) => (
                      <div class="factory-check-suggestion" role="status">
                        <span>{suggestion().note ?? t("factoryProjects.check.suggest")}</span>
                        <Button size="xs" onClick={suggestion().onRun}>
                          {t("factoryProjects.check.run")}
                        </Button>
                        <Button variant="ghost" size="xs" onClick={suggestion().onDismiss}>
                          {t("factoryProjects.check.dismiss")}
                        </Button>
                      </div>
                    )}
                  </Show>
                </>
              ) : undefined
            }
            onBack={props.onBack}
            onOpenSchedule={() => props.onOpenSchedule(channelId)}
            onRetry={refresh}
            onRerunCheck={() => props.rerunCheck(channelId)}
            onOpenTask={openSheet}
            onNewRequest={() => setIntakeOpen(true)}
            onOpenReview={props.onOpenReview}
            onStopTask={(itemId) => taskAction(itemId, "stopTask")}
            onResumeTask={(itemId) => taskAction(itemId, "resumeTask")}
            onApply={async (change) => {
              await board.apply(change);
            }}
            onDropTask={async (itemId) => {
              await slpcHost.dropItem(itemId);
              void board.reload();
            }}
            onDeleteTask={async (itemId) => {
              await slpcHost.deleteItem(itemId);
              void board.reload();
            }}
            onNewGoal={() => {
              setGoalError(undefined);
              openGoal();
            }}
          />
        </div>
        <Show when={board.detail()}>
          {(detail) => (
            <SlpcSheet
              detail={detail()}
              agents={bots()}
              parents={parents()}
              groups={groups()}
              busy={board.busy()}
              error={board.actionError()}
              onClose={closeSheet}
              onApply={(change) => board.apply(change)}
              onSelectItem={(id) => board.select(id)}
              onOpenTask={(taskChannel, rootTaskId) =>
                void openGroupTask(
                  {
                    showAgents: windowPage.showAgents,
                    open: channels.open,
                    page: () => channels.state.page,
                    loadOlder: channels.loadOlder,
                    focusMessage: focusChannelMessage,
                  },
                  taskChannel,
                  rootTaskId,
                )
              }
            />
          )}
        </Show>
      </div>
      <Show when={intakeOpen()}>
        <SlpcIntakeDialog
          parents={parents()}
          groups={groups()}
          channelId={channelId}
          busy={board.busy()}
          error={board.actionError()}
          onClose={() => setIntakeOpen(false)}
          onSubmit={async (change) => {
            const result = await board.apply(change);
            if (result !== null) setIntakeOpen(false);
          }}
        />
      </Show>
      <Show when={goalOpen()}>
        <SlpcNewGoalDialog
          groups={groups()}
          channelId={channelId}
          initialChannelId={channelId}
          busy={goalBusy()}
          error={goalError()}
          onClose={() => closeGoal()}
          onSubmit={submitGoal}
        />
      </Show>
    </>
  );
}
