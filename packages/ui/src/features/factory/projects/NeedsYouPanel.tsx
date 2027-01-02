import type { ProjectNeed, ProjectPlanItem } from "@brewbot/contracts/ipc";
import type { JSX } from "@solidjs/web";
import { createMemo, createSignal, For, Show, untrack } from "solid-js";
import { Button } from "../../../button";
import type { AgentProfile } from "../../../data";
import { useText } from "../../../text";
import { AgentAvatar } from "../../agents/AgentAvatar";
import { STEP_KEY } from "../project/factory-project-model";

export const NEEDS_ROW_LIMIT = 6;
export const PLAN_VISIBLE_LIMIT = 3;

export interface NeedsYouProject {
  channelId: string;
  name: string;
  needs: readonly ProjectNeed[];
  planItems: readonly ProjectPlanItem[];
  planTotal: number;
}

export interface NeedsYouActions {
  review(channelId: string, itemId: number): void;
  open(channelId: string, itemId: number): void;
  resume(channelId: string, itemId: number): Promise<void>;
  openPlan(channelId: string): void;
  approve(channelId: string, items: readonly ProjectPlanItem[]): Promise<void>;
}

export interface NeedsYouPanelProps {
  head: JSX.Element;
  projects: readonly NeedsYouProject[];
  agents: readonly AgentProfile[];
  /** Waiting tasks the host left out of `needs`, which it caps per project. */
  unlisted: number;
  working: number;
  doneToday: number | null;
  actions: NeedsYouActions;
}

interface RowPlace {
  key: string;
  channelId: string;
  project: string;
}
type PlanRow = RowPlace & { kind: "plan"; items: readonly ProjectPlanItem[]; total: number };
type NeedRow = RowPlace & { kind: "need"; need: ProjectNeed };
type NeedsRow = PlanRow | NeedRow;

function withKey<T>(record: Readonly<Record<string, T>>, key: string, value: T | null): Record<string, T> {
  const next = { ...record };
  if (value === null) delete next[key];
  else next[key] = value;
  return next;
}

// A row key holds its kind, so a keyed row never changes kind.
const asPlan = (row: () => NeedsRow, first: PlanRow) => () => {
  const current = row();
  return current.kind === "plan" ? current : first;
};
const asNeed = (row: () => NeedsRow, first: NeedRow) => () => {
  const current = row();
  return current.kind === "need" ? current : first;
};

export function NeedsYouPanel(props: NeedsYouPanelProps) {
  const { t, errorMessage } = useText();
  const [showAll, setShowAll] = createSignal(false);
  const [expanded, setExpanded] = createSignal<Readonly<Record<string, boolean>>>({});
  const [busy, setBusy] = createSignal<Readonly<Record<string, boolean>>>({});
  const [errors, setErrors] = createSignal<Readonly<Record<string, string>>>({});
  const inFlight = new Set<string>();

  const rows = createMemo((): NeedsRow[] =>
    props.projects.flatMap((project) => {
      const plan: NeedsRow[] =
        project.planItems.length > 0
          ? [
              {
                kind: "plan",
                key: `plan:${project.channelId}`,
                channelId: project.channelId,
                project: project.name,
                items: project.planItems,
                total: project.planTotal,
              },
            ]
          : [];
      const needs: NeedsRow[] = project.needs.map((need) => ({
        kind: "need",
        key: `need:${project.channelId}:${need.itemId}`,
        channelId: project.channelId,
        project: project.name,
        need,
      }));
      return [...plan, ...needs];
    }),
  );
  const shown = () => (showAll() ? rows() : rows().slice(0, NEEDS_ROW_LIMIT));
  const agentOf = (agentId: string | null) => props.agents.find((agent) => agent.id === agentId);
  const botOf = (agentId: string | null) => agentOf(agentId)?.name ?? "--";

  // One request per row at a time: a second click while one is in flight does nothing.
  async function run(key: string, action: () => Promise<void>): Promise<void> {
    if (inFlight.has(key)) return;
    inFlight.add(key);
    setBusy((current) => withKey(current, key, true));
    setErrors((current) => withKey(current, key, null));
    try {
      await action();
    } catch (caught) {
      setErrors((current) => withKey(current, key, errorMessage(caught, t("factoryProjects.needs.error"))));
    } finally {
      inFlight.delete(key);
      setBusy((current) => withKey(current, key, null));
    }
  }

  function needItem(row: () => NeedRow): JSX.Element {
    const need = () => row().need;
    const stopped = () => need().step === "stopped" || need().step === "blocked";
    return (
      <li class="factory-unassigned-row factory-needs-row">
        <span class="factory-needs-agent">
          <AgentAvatar agent={agentOf(need().agentId)} motion="idle" class="factory-face" />
        </span>
        <span class="factory-unassigned-work-name">
          <span>
            #{need().itemId} {need().title}
          </span>
          <span class="factory-needs-meta">
            {botOf(need().agentId)} · {row().project} · {t(STEP_KEY[need().step])}
          </span>
          <Show when={need().step === "blocked" && need().reason}>
            {(reason) => <span class="factory-needs-meta">{reason()}</span>}
          </Show>
        </span>
        <Show
          when={need().reviewable}
          fallback={
            <Show
              when={stopped()}
              fallback={
                <Button
                  variant="link"
                  size="sm"
                  class="factory-link"
                  onClick={() => props.actions.open(row().channelId, need().itemId)}
                >
                  {t("common.open")}
                </Button>
              }
            >
              <Button
                variant="link"
                size="sm"
                class="factory-link"
                disabled={busy()[row().key] === true}
                onClick={() => void run(row().key, () => props.actions.resume(row().channelId, need().itemId))}
              >
                {t("factoryProject.continue")}
              </Button>
            </Show>
          }
        >
          <Button
            variant="link"
            size="sm"
            class="factory-link"
            onClick={() => props.actions.review(row().channelId, need().itemId)}
          >
            {t("factoryProject.card.review")}
          </Button>
        </Show>
        <Show when={errors()[row().key]}>
          {(message) => (
            <p class="factory-notice" role="alert">
              {message()}
            </p>
          )}
        </Show>
      </li>
    );
  }

  function planItem(row: () => PlanRow): JSX.Element {
    const hidden = () => row().items.length > PLAN_VISIBLE_LIMIT;
    // The host sends at most 20 titles. A longer plan is approved on the plan page, where all titles show.
    const complete = () => row().items.length === row().total;
    const open = () => expanded()[row().key] === true;
    // A hidden title must be seen before Approve works, so Approve waits for the expand.
    const approveReady = () => !hidden() || open();
    const titles = () => (open() ? row().items : row().items.slice(0, PLAN_VISIBLE_LIMIT));
    return (
      <li class="factory-unassigned-row factory-needs-row factory-needs-plan">
        <span class="factory-unassigned-work-name">
          <span>{t("factoryProjects.needs.planTitle", { count: row().total })}</span>
          <span class="factory-needs-meta">{row().project}</span>
          <ul class="factory-needs-plan-list">
            <For each={titles()}>
              {(item) => (
                <li>
                  #{item.itemId} {item.title}
                </li>
              )}
            </For>
          </ul>
          <Show when={hidden()}>
            <span class="factory-needs-meta">
              <Button
                variant="link"
                size="sm"
                class="factory-link"
                aria-expanded={open() ? "true" : "false"}
                onClick={() => setExpanded((current) => ({ ...current, [row().key]: !open() }))}
              >
                {t("factoryProjects.needs.planShowAll")}
              </Button>
              <Show when={!open()}>
                <span>{t("factoryProjects.needs.more", { n: row().total - PLAN_VISIBLE_LIMIT })}</span>
              </Show>
            </span>
          </Show>
        </span>
        <Show when={complete()}>
          <Button
            variant="default"
            size="sm"
            disabled={busy()[row().key] === true || !approveReady()}
            onClick={() => void run(row().key, () => props.actions.approve(row().channelId, row().items))}
          >
            {t("slpcBoard.approval.approve")}
          </Button>
        </Show>
        <Button variant="link" size="sm" class="factory-link" onClick={() => props.actions.openPlan(row().channelId)}>
          {t("common.open")}
        </Button>
        <Show when={errors()[row().key]}>
          {(message) => (
            <p class="factory-notice" role="alert">
              {message()}
            </p>
          )}
        </Show>
      </li>
    );
  }

  return (
    <section class="factory-needs-panel">
      <h2 class="factory-sr-only">{t("factoryProjects.needs.title")}</h2>
      <div class="factory-needs-head">{props.head}</div>
      <Show when={rows().length > 0}>
        <ul
          class="factory-unassigned-list factory-unassigned-rows factory-needs-list"
          aria-label={t("factoryProjects.needs.title")}
        >
          <For each={shown()} keyed={(row) => row.key}>
            {(row) => {
              const first = untrack(row);
              return first.kind === "plan" ? planItem(asPlan(row, first)) : needItem(asNeed(row, first));
            }}
          </For>
        </ul>
        <Show when={rows().length > NEEDS_ROW_LIMIT && !showAll()}>
          <Button variant="link" size="sm" class="factory-link" onClick={() => setShowAll(true)}>
            {t("factoryProjects.needs.showAll")}
          </Button>
        </Show>
        <Show when={props.unlisted > 0 && (showAll() || rows().length <= NEEDS_ROW_LIMIT)}>
          <p class="factory-needs-meta factory-needs-unlisted">
            {t("factoryProjects.needs.more", { n: props.unlisted })}
          </p>
        </Show>
        <footer class="factory-needs-foot">
          <span>{t("factoryProjects.needs.working", { count: props.working })}</span>
          <span>
            {props.doneToday === null ? "--" : t("factoryProjects.card.doneToday", { count: props.doneToday })}
          </span>
        </footer>
      </Show>
    </section>
  );
}
