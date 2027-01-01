import type { ProjectTaskStep, SlpcRole } from "@brewbot/contracts/ipc";
import { createSignal, For, Show } from "solid-js";
import { Button } from "../../../button";
import type { AgentProfile } from "../../../data";
import { Spinner } from "../../../surface";
import { useText } from "../../../text";
import { AgentAvatar } from "../../agents/AgentAvatar";
import { ROLE_KEY } from "../../slpc-board/slpc-board-model";

export const TEAM_TASK_LIMIT = 5;

export type TeamAgent = Pick<AgentProfile, "id" | "name" | "avatarSeed" | "avatarHue" | "avatarColor" | "avatarUrl">;

export interface TeamThread {
  itemId: number;
  title: string;
  step: ProjectTaskStep;
}

export interface TeamTask {
  itemId: number;
  title: string;
}

export interface TeamBot {
  agent: TeamAgent;
  role: SlpcRole | null;
  main: boolean;
  tasks: readonly TeamTask[];
  threads: readonly TeamThread[];
}

export interface TeamSectionProps {
  projectName: string;
  threadLimit: number;
  running: number;
  bots: readonly TeamBot[];
  candidates: readonly TeamAgent[];
  loading?: boolean | undefined;
  busy: boolean;
  error?: string | undefined;
  onAddBot: (agentId: string) => void;
  onRemoveBot: (agentId: string) => void;
  onSetMain: (agentId: string) => void;
  onOpenTask: (itemId: number) => void;
  onStopTask: (itemId: number) => void;
  onOpenSkills?: ((agentId: string) => void) | undefined;
}

const STOPPABLE: readonly ProjectTaskStep[] = ["starting", "working", "inReview"];
const STEP_KEY = {
  notApproved: "factoryProject.step.notApproved",
  queued: "factoryProject.step.queued",
  starting: "factoryProject.step.starting",
  working: "factoryTeam.working",
  inReview: "factoryProject.step.inReview",
  ready: "factoryProject.step.ready",
  stopped: "factoryTeam.stopped",
  blocked: "factoryProject.step.blocked",
  done: "factoryTeam.done",
} as const satisfies Record<ProjectTaskStep, string>;

export function TeamSection(props: TeamSectionProps) {
  const { t, format } = useText();
  const [adding, setAdding] = createSignal(false);
  const [removingId, setRemovingId] = createSignal<string | null>(null);
  const openTasks = (bot: TeamBot) => bot.tasks.filter((task) => !bot.threads.some((th) => th.itemId === task.itemId));
  const roleText = (role: SlpcRole | null) => (role === null ? t("slpcBoard.role.none") : t(ROLE_KEY[role]));

  return (
    <section class="fh-team" aria-label={t("factoryTeam.title")} aria-busy={props.busy ? "true" : undefined}>
      <header class="fh-section-head">
        <span class="fh-grow" />
        <Show when={props.threadLimit > 0}>
          <span class="fh-muted">
            {t("factoryTeam.threadsCount", {
              running: format.number(props.running),
              limit: format.number(props.threadLimit),
            })}
          </span>
        </Show>
        <Button
          variant="outline"
          size="sm"
          aria-expanded={adding() ? "true" : "false"}
          disabled={props.busy}
          onClick={() => setAdding(!adding())}
        >
          {t("factoryTeam.add")}
        </Button>
      </header>

      <Show when={props.error}>
        {(message) => (
          <p class="fh-error" role="alert">
            {message()}
          </p>
        )}
      </Show>

      <Show when={adding()}>
        <div class="fh-panel">
          <Show when={props.candidates.length > 0} fallback={<p class="fh-muted">{t("factoryTeam.addNone")}</p>}>
            <p class="fh-panel-title">{t("factoryTeam.addTitle", { project: props.projectName })}</p>
            <ul class="fh-list">
              <For each={props.candidates}>
                {(agent) => (
                  <li class="fh-row">
                    <AgentAvatar agent={agent} class="fh-avatar" motion="idle" />
                    <span class="fh-grow">{agent.name}</span>
                    <Button size="xs" disabled={props.busy} onClick={() => props.onAddBot(agent.id)}>
                      {t("factoryTeam.addConfirm")}
                    </Button>
                  </li>
                )}
              </For>
            </ul>
          </Show>
        </div>
      </Show>

      <Show when={props.loading}>
        <div class="fh-loading" role="status">
          <Spinner size="lg" />
          <span class="fh-sr-only">{t("factoryTeam.loading")}</span>
        </div>
      </Show>

      <Show when={!props.loading && props.bots.length === 0}>
        <p class="fh-muted">{t("factoryTeam.empty")}</p>
      </Show>

      <ul class="fh-bots">
        <For each={props.bots}>
          {(bot) => (
            <li class="fh-bot" data-main={bot.main ? "" : undefined}>
              <div class="fh-bot-head">
                <AgentAvatar agent={bot.agent} class="fh-avatar" motion="idle" />
                <div class="fh-bot-name">
                  <strong>{bot.agent.name}</strong>
                  <span class="fh-muted">{roleText(bot.role)}</span>
                </div>
                <Show when={bot.main}>
                  <span class="fh-badge">{t("factoryTeam.mainBadge")}</span>
                </Show>
              </div>

              <Show when={openTasks(bot).length > 0}>
                <div class="fh-bot-block">
                  <span class="fh-label">{t("factoryTeam.tasks")}</span>
                  <ul class="fh-list">
                    <For each={openTasks(bot).slice(0, TEAM_TASK_LIMIT)}>
                      {(task) => (
                        <li class="fh-row">
                          <Button
                            variant="link"
                            size="sm"
                            class="fh-link"
                            onClick={() => props.onOpenTask(task.itemId)}
                          >
                            <span class="fh-ellipsis">
                              #{task.itemId} {task.title}
                            </span>
                          </Button>
                        </li>
                      )}
                    </For>
                  </ul>
                </div>
              </Show>

              <div class="fh-bot-block">
                <span class="fh-label">{t("factoryTeam.threads")}</span>
                <Show
                  when={bot.threads.length > 0}
                  fallback={<span class="fh-muted">{t("factoryTeam.noThreads")}</span>}
                >
                  <ul class="fh-list">
                    <For each={bot.threads}>
                      {(thread) => (
                        <li class="fh-thread">
                          <Button
                            variant="link"
                            size="sm"
                            class="fh-link fh-ellipsis fh-thread-title"
                            onClick={() => props.onOpenTask(thread.itemId)}
                          >
                            #{thread.itemId} {thread.title}
                          </Button>
                          <div class="fh-thread-foot">
                            <span class="fh-badge">{t(STEP_KEY[thread.step])}</span>
                            <Show when={STOPPABLE.includes(thread.step)}>
                              <Button
                                variant="outline"
                                size="xs"
                                disabled={props.busy}
                                onClick={() => props.onStopTask(thread.itemId)}
                              >
                                {t("factoryTeam.stop")}
                              </Button>
                            </Show>
                          </div>
                        </li>
                      )}
                    </For>
                  </ul>
                </Show>
              </div>

              <div class="fh-bot-actions">
                <Show when={!bot.main}>
                  <Button
                    variant="outline"
                    size="xs"
                    disabled={props.busy}
                    onClick={() => props.onSetMain(bot.agent.id)}
                  >
                    {t("factoryTeam.setMain")}
                  </Button>
                </Show>
                <Show when={props.onOpenSkills}>
                  <Button variant="ghost" size="xs" onClick={() => props.onOpenSkills?.(bot.agent.id)}>
                    {t("factoryTeam.skills")}
                  </Button>
                </Show>
                <span class="fh-grow" />
                <Button
                  variant="destructive-ghost"
                  size="xs"
                  disabled={props.busy}
                  onClick={() => setRemovingId(bot.agent.id)}
                >
                  {t("factoryTeam.remove")}
                </Button>
              </div>

              <Show when={removingId() === bot.agent.id}>
                <div class="fh-confirm" role="alert">
                  <p>{t("factoryTeam.removeAsk", { name: bot.agent.name, project: props.projectName })}</p>
                  <Show
                    when={bot.tasks.length > 0}
                    fallback={<p>{t("factoryTeam.removeNoTasks", { name: bot.agent.name })}</p>}
                  >
                    <p>{t("factoryTeam.removeTasks", { name: bot.agent.name })}</p>
                    <ul class="fh-list">
                      <For each={bot.tasks}>
                        {(task) => (
                          <li>
                            #{task.itemId} {task.title}
                          </li>
                        )}
                      </For>
                    </ul>
                  </Show>
                  <div class="fh-actions">
                    <Button variant="outline" size="sm" onClick={() => setRemovingId(null)}>
                      {t("factoryTeam.cancel")}
                    </Button>
                    <Button
                      variant="destructive"
                      size="sm"
                      disabled={props.busy}
                      onClick={() => {
                        props.onRemoveBot(bot.agent.id);
                        setRemovingId(null);
                      }}
                    >
                      {t("factoryTeam.removeConfirm")}
                    </Button>
                  </div>
                </div>
              </Show>
            </li>
          )}
        </For>
      </ul>
    </section>
  );
}
