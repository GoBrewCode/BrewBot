import type {
  ProjectActivity,
  ProjectSummary,
  ProjectTaskProgress,
  SlpcChange,
  SlpcListItem,
} from "@brewbot/contracts/ipc";
import {
  ArrowLeft,
  Badge,
  Button,
  buttonVariants,
  CalendarDays,
  DropdownMenu,
  Ellipsis,
  Heading,
  Plus,
  Spinner,
} from "@brewbot/ui";
import { useText } from "@brewbot/ui/text";
import type { JSX } from "@solidjs/web";
import { createMemo, createSignal, For, Show } from "solid-js";
import type { SlpcBoardAgent, SlpcBoardStatus } from "../../slpc-board/slpc-board-model";
import { FactoryProjectCommits } from "./FactoryProjectCommits";
import { FactoryProjectFirstSteps } from "./FactoryProjectFirstSteps";
import { FactoryProjectTasks } from "./FactoryProjectTasks";

export { columnOf } from "./factory-project-model";

export const PROJECT_SECTIONS = ["work", "plan", "checks", "rules", "docs", "team", "history", "settings"] as const;
export type ProjectSection = (typeof PROJECT_SECTIONS)[number];

export const SECTION_KEY = {
  work: "factoryProject.section.work",
  plan: "factoryProject.section.plan",
  checks: "factoryProject.section.checks",
  rules: "factoryProject.section.rules",
  docs: "factoryProject.section.docs",
  team: "factoryProject.section.team",
  history: "factoryProject.section.history",
  settings: "factoryProject.section.settings",
} as const;

// null means unknown; it is shown as "--", never as 0.
export interface ProjectSectionCounts {
  plan: number | null;
  checksMet: number | null;
  checksTotal: number | null;
  team: number | null;
}

export interface FactoryProjectViewProps {
  project: ProjectSummary | null;
  title?: string;
  activity: ProjectActivity | null;
  tasks: readonly SlpcListItem[];
  progress?: ReadonlyMap<number, ProjectTaskProgress>;
  bots: readonly SlpcBoardAgent[];
  members: readonly SlpcBoardAgent[];
  status: SlpcBoardStatus;
  error?: unknown;
  section?: ProjectSection;
  onSectionChange?: (section: ProjectSection) => void;
  counts?: ProjectSectionCounts;
  rulesSet?: boolean | null;
  sections?: Partial<Record<Exclude<ProjectSection, "work">, JSX.Element>>;
  criteriaReport?: JSX.Element;
  onBack: () => void;
  onRetry: () => void;
  onRerunCheck: () => void;
  onOpenTask: (itemId: number) => void;
  onOpenReview: (itemId: number) => void;
  onStopTask: (itemId: number) => void | Promise<void>;
  onResumeTask: (itemId: number) => void | Promise<void>;
  onApply?: (change: SlpcChange) => void | Promise<void>;
  onDropTask?: (itemId: number) => void | Promise<void>;
  onDeleteTask?: (itemId: number) => void | Promise<void>;
  checkRunning?: boolean;
  onNewGoal?: () => void;
  onNewRequest?: () => void;
  onOpenSchedule?: () => void;
  notice?: JSX.Element;
}

const SPLIT_MIN = 30;
const SPLIT_MAX = 70;
const SPLIT_STEP = 2;

export function FactoryProjectView(props: FactoryProjectViewProps) {
  const { t, format, errorMessage } = useText();
  const [pane, setPane] = createSignal<"commit" | "task">("task");
  const [split, setSplit] = createSignal(44);
  const [localSection, setLocalSection] = createSignal<ProjectSection>("work");
  const [menuOpen, setMenuOpen] = createSignal(false);
  let body: HTMLDivElement | undefined;
  let menu: HTMLElement | undefined;

  const section = () => props.section ?? localSection();
  const progress = createMemo(
    () => props.progress ?? new Map((props.activity?.tasks ?? []).map((entry) => [entry.itemId, entry] as const)),
  );
  // Goals belong to Plan: they are not board tasks and do not count toward the board.
  const boardTasks = createMemo(() => props.tasks.filter((item) => !item.goal));
  const count = (value: number | null | undefined) =>
    value === null || value === undefined ? "--" : format.number(value);
  const checksLabel = () => `${count(props.counts?.checksMet)}/${count(props.counts?.checksTotal)}`;
  const badge = (name: ProjectSection): string | null => {
    if (name === "plan") return count(props.counts?.plan);
    if (name === "checks") return checksLabel();
    if (name === "team") return count(props.counts?.team);
    return null;
  };
  const content = (): JSX.Element | undefined => {
    const name = section();
    if (name === "work") return undefined;
    return props.sections?.[name] ?? (name === "checks" ? props.criteriaReport : undefined);
  };

  function choose(name: ProjectSection) {
    setLocalSection(name);
    setMenuOpen(false);
    props.onSectionChange?.(name);
  }

  // Arrow keys, Home and End move between the menu items; the focused item is also the one that gets chosen.
  function moveMenu(event: KeyboardEvent) {
    const items = [...(menu?.querySelectorAll<HTMLButtonElement>("button[data-section]") ?? [])];
    const at = items.findIndex((item) => item.matches(":focus"));
    let next: number | null = null;
    if (event.key === "ArrowDown") next = (at + 1) % items.length;
    else if (event.key === "ArrowUp") next = (at - 1 + items.length) % items.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = items.length - 1;
    if (next === null) return;
    event.preventDefault();
    items[next]?.focus();
  }

  const clamp = (value: number) => Math.min(SPLIT_MAX, Math.max(SPLIT_MIN, value));

  function dragSplit(event: PointerEvent) {
    event.preventDefault();
    const box = body?.getBoundingClientRect();
    if (!box) return;
    const move = (next: PointerEvent) => setSplit(clamp(((next.clientX - box.left) / box.width) * 100));
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  function keySplit(event: KeyboardEvent) {
    if (event.key === "ArrowLeft") setSplit(clamp(split() - SPLIT_STEP));
    else if (event.key === "ArrowRight") setSplit(clamp(split() + SPLIT_STEP));
    else return;
    event.preventDefault();
  }

  return (
    <div class="factory-project">
      <header class="fp-head">
        <Button variant="ghost" size="icon" aria-label={t("factoryProject.back")} onClick={() => props.onBack()}>
          <ArrowLeft aria-hidden="true" />
        </Button>
        <Heading as="h2" size="lg" class="fp-title">
          {props.project?.name ?? props.title ?? "--"}
          <span class="fp-branch"> · {props.project?.mainBranch ?? "--"}</span>
        </Heading>
        <Badge variant="secondary" class="fp-threads">
          {t("factoryProject.header.threads", {
            value: props.activity
              ? `${format.number(props.activity.running)}/${format.number(props.activity.threadLimit)}`
              : "--",
          })}
        </Badge>
        <span class="fp-grow" />
        <Show when={props.onOpenSchedule}>
          <Button
            variant="ghost"
            size="icon"
            aria-label={t("factoryProject.header.schedule")}
            onClick={() => props.onOpenSchedule?.()}
          >
            <CalendarDays aria-hidden="true" />
          </Button>
        </Show>
        <Show when={props.onNewGoal}>
          <Button onClick={() => props.onNewGoal?.()}>
            <Plus aria-hidden="true" />
            {t("factoryProject.header.newGoal")}
          </Button>
        </Show>
        <Show when={props.onNewRequest}>
          <DropdownMenu.Root placement="bottom-end" gutter={4} modal={false}>
            <DropdownMenu.Trigger
              class={buttonVariants({ variant: "outline", size: "icon" })}
              aria-label={t("factoryProject.header.moreAdd")}
            >
              <Ellipsis aria-hidden="true" />
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content>
                <DropdownMenu.Item onSelect={() => props.onNewRequest?.()}>
                  {t("slpcBoard.intake.title")}
                </DropdownMenu.Item>
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
        </Show>
      </header>
      <Show when={props.notice}>{(notice) => <div class="fp-notice">{notice()}</div>}</Show>

      <div class="fp-frame">
        <nav class="fp-menu" aria-label={t("factoryProject.menu.label")} ref={menu} onKeyDown={moveMenu}>
          <Button
            variant="outline"
            size="sm"
            class="fp-menu-toggle"
            aria-expanded={menuOpen() ? "true" : "false"}
            onClick={() => setMenuOpen(!menuOpen())}
          >
            {t(SECTION_KEY[section()])}
          </Button>
          <ul class="fp-menu-list" data-open={menuOpen() ? "" : undefined}>
            <For each={PROJECT_SECTIONS}>
              {(name) => (
                <li>
                  <Button
                    variant="ghost"
                    size="sm"
                    data-section={name}
                    class="fp-menu-item"
                    aria-current={section() === name ? "page" : undefined}
                    onClick={() => choose(name)}
                  >
                    <span>{t(SECTION_KEY[name])}</span>
                    <Show when={badge(name)}>{(value) => <span class="fp-menu-count">{value()}</span>}</Show>
                  </Button>
                </li>
              )}
            </For>
          </ul>
        </nav>

        <div class="fp-main">
          <Show when={section() !== "work"}>
            <div class="fp-section-head">
              <h3 class="fp-section-title">{t(SECTION_KEY[section()])}</h3>
              <span class="fp-grow" />
              <Show when={section() === "checks"}>
                <Button
                  variant="outline"
                  size="xs"
                  disabled={props.checkRunning === true}
                  onClick={() => props.onRerunCheck()}
                >
                  <Show when={props.checkRunning === true}>
                    <Spinner size="sm" />
                  </Show>
                  {t("factoryProject.header.runCheck")}
                </Button>
              </Show>
            </div>
            <section class="fp-section-page" data-section-page={section()}>
              {content() ?? <p class="fp-muted fp-pad">{t("factoryProject.section.empty")}</p>}
            </section>
          </Show>

          <Show when={section() === "work"}>
            <Show when={props.status === "loading"}>
              <div class="fp-loading" role="status">
                <Spinner size="lg" />
                <span class="fp-sr-only">{t("factoryProject.state.loading")}</span>
              </div>
            </Show>
            <Show when={props.status === "error"}>
              <div class="fp-state" role="alert">
                <p>{errorMessage(props.error, t("factoryProject.state.error"))}</p>
                <Button variant="outline" size="sm" onClick={() => props.onRetry()}>
                  {t("factoryProject.retry")}
                </Button>
              </div>
            </Show>

            <Show when={props.status === "ready"}>
              <Show
                when={!(boardTasks().length === 0 && (props.activity?.cells.length ?? 0) === 0)}
                fallback={
                  <FactoryProjectFirstSteps
                    criteria={
                      props.counts?.checksMet == null || props.counts?.checksTotal == null
                        ? null
                        : { met: props.counts.checksMet, total: props.counts.checksTotal }
                    }
                    rulesSet={props.rulesSet ?? null}
                    onRerunCheck={props.onRerunCheck}
                    onOpenSection={choose}
                    onNewGoal={props.onNewGoal}
                  />
                }
              >
                <fieldset class="fp-switch">
                  <legend class="fp-sr-only">{t("factoryProject.switch.label")}</legend>
                  <Button
                    variant="outline"
                    size="sm"
                    aria-pressed={pane() === "commit" ? "true" : "false"}
                    onClick={() => {
                      setPane("commit");
                    }}
                  >
                    {t("factoryProject.switch.commits")}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    aria-pressed={pane() === "task" ? "true" : "false"}
                    onClick={() => {
                      setPane("task");
                    }}
                  >
                    {t("factoryProject.switch.tasks")}
                  </Button>
                </fieldset>
                <div class="fp-body" ref={body} style={{ "--fp-split": `${split()}%` }}>
                  <section class="fp-pane" data-pane="commit" data-active={pane() === "commit" ? "" : undefined}>
                    <FactoryProjectCommits
                      activity={props.activity}
                      bots={props.bots}
                      tasks={boardTasks()}
                      progress={progress()}
                      onOpenTask={props.onOpenTask}
                    />
                  </section>
                  <hr
                    class="fp-splitter"
                    aria-orientation="vertical"
                    aria-label={t("factoryProject.splitter.label")}
                    aria-valuemin={SPLIT_MIN}
                    aria-valuemax={SPLIT_MAX}
                    aria-valuenow={Math.round(split())}
                    tabindex={0}
                    onPointerDown={dragSplit}
                    onKeyDown={keySplit}
                  />
                  <section class="fp-pane" data-pane="task" data-active={pane() === "task" ? "" : undefined}>
                    <FactoryProjectTasks
                      tasks={boardTasks()}
                      progress={progress()}
                      bots={props.bots}
                      members={props.members}
                      onOpenTask={props.onOpenTask}
                      onOpenReview={props.onOpenReview}
                      onStopTask={props.onStopTask}
                      onResumeTask={props.onResumeTask}
                      onApply={props.onApply}
                      onDropTask={props.onDropTask}
                      onDeleteTask={props.onDeleteTask}
                    />
                  </section>
                </div>
              </Show>
            </Show>
          </Show>
        </div>
      </div>
    </div>
  );
}
