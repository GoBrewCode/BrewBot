import type { SlpcChange } from "@brewbot/contracts/ipc";
import { createMemo, createSignal, For, Show } from "solid-js";
import { Button } from "../../../button";
import { Field, NativeSelect } from "../../../form";
import { Spinner } from "../../../surface";
import { useText } from "../../../text";
import { SlpcInterventionForm } from "../../slpc-board/SlpcInterventionForm";
import { STATE_KEY } from "../../slpc-board/slpc-board-model";
import {
  filterHistory,
  groupByDay,
  HISTORY_KINDS,
  HISTORY_PAGE,
  type HistoryEvent,
  type HistoryFilter,
  type HistoryKind,
  type HistoryUsageDay,
  interventionOf,
  pageOf,
  stageOf,
} from "./harness-history-model";

export interface HistoryBot {
  id: string;
  name: string;
}

export interface HistoryTask {
  itemId: number;
  title: string;
}

export interface HistorySectionProps {
  events: readonly HistoryEvent[];
  bots: readonly HistoryBot[];
  tasks: readonly HistoryTask[];
  usage: readonly HistoryUsageDay[];
  loading?: boolean | undefined;
  error?: string | undefined;
  busy: boolean;
  onRetry?: (() => void) | undefined;
  onWriteIntervention: (change: SlpcChange) => void;
  onOpenTask: (itemId: number) => void;
}

const KIND_KEY = {
  assigned: "factoryHistory.kind.assigned",
  stage: "factoryHistory.kind.stage",
  review: "factoryHistory.kind.review",
  updated: "factoryHistory.kind.updated",
  approved: "factoryHistory.kind.approved",
  sentBack: "factoryHistory.kind.sentBack",
  stopped: "factoryHistory.stopped",
  resumed: "factoryHistory.kind.resumed",
  pushed: "factoryHistory.kind.pushed",
  conflict: "factoryHistory.kind.conflict",
  edited: "factoryHistory.kind.edited",
  intervention: "factoryHistory.kind.intervention",
} as const satisfies Record<HistoryKind, string>;

const TYPE_KEY = {
  correction: "slpcBoard.intervention.type.correction",
  override: "slpcBoard.intervention.type.override",
  escalation: "slpcBoard.intervention.type.escalation",
  approval: "slpcBoard.intervention.type.approval",
} as const;

const SOURCE_KEY = {
  human: "slpcBoard.intervention.source.human",
  reviewer: "slpcBoard.intervention.source.reviewer",
  ci: "slpcBoard.intervention.source.ci",
  agent: "slpcBoard.intervention.source.agent",
} as const;

const ALL = "";

function kindOf(value: string): HistoryKind | null {
  return HISTORY_KINDS.find((entry) => entry === value) ?? null;
}

export function HistorySection(props: HistorySectionProps) {
  const { t, format } = useText();
  const [bot, setBot] = createSignal(ALL);
  const [task, setTask] = createSignal(ALL);
  const [kind, setKind] = createSignal(ALL);
  const [shown, setShown] = createSignal(HISTORY_PAGE);
  const [writing, setWriting] = createSignal(ALL);
  const [noteOpen, setNoteOpen] = createSignal(false);
  const [showAllDays, setShowAllDays] = createSignal(false);
  const usedDays = createMemo(() => props.usage.filter((day) => (day.tokens ?? 0) > 0 || (day.costUsd ?? 0) > 0));
  const shownDays = () => (showAllDays() ? props.usage : usedDays());

  const filter = (): HistoryFilter => ({
    bot: bot(),
    task: task() === ALL ? null : Number(task()),
    kind: kindOf(kind()),
  });
  const matched = createMemo(() => filterHistory(props.events, filter()));
  const page = createMemo(() => pageOf(matched(), shown()));
  const groups = createMemo(() => groupByDay(page()));
  const name = (actor: string) => props.bots.find((entry) => entry.id === actor)?.name ?? actor;
  const sentence = (text: string) =>
    props.bots.reduce(
      (result, entry) => result.replaceAll(`agent:${entry.id}`, entry.name).replaceAll(entry.id, entry.name),
      text,
    );
  const when = (iso: string) => format.date(new Date(iso), { dateStyle: "medium", timeStyle: "short" });
  const money = (value: number | null) =>
    value === null ? "--" : format.number(value, { style: "currency", currency: "USD" });
  const tokens = (value: number | null) =>
    value === null ? "--" : t("factoryHistory.usage.tokens", { count: format.number(value) });
  const writingTask = () => (writing() === ALL ? null : Number(writing()));

  return (
    <section class="fh-history" aria-label={t("factoryHistory.title")} aria-busy={props.busy ? "true" : undefined}>
      <Show when={props.error}>
        {(message) => (
          <div class="fh-error" role="alert">
            <p>{message()}</p>
            <Show when={props.onRetry}>
              {(retry) => (
                <Button variant="outline" size="sm" onClick={() => retry()()}>
                  {t("factoryHistory.retry")}
                </Button>
              )}
            </Show>
          </div>
        )}
      </Show>

      <Show when={props.loading}>
        <div class="fh-loading" role="status">
          <Spinner size="lg" />
          <span class="fh-sr-only">{t("factoryHistory.loading")}</span>
        </div>
      </Show>

      <Show when={!props.loading}>
        <div class="fh-filters">
          <Field label={t("factoryHistory.filter.bot")}>
            <NativeSelect
              value={bot()}
              onChange={(event) => {
                setBot(event.currentTarget.value);
                setShown(HISTORY_PAGE);
              }}
            >
              <option value={ALL}>{t("factoryHistory.filter.all")}</option>
              <For each={props.bots}>{(entry) => <option value={entry.id}>{entry.name}</option>}</For>
            </NativeSelect>
          </Field>
          <Field label={t("factoryHistory.filter.task")}>
            <NativeSelect
              value={task()}
              onChange={(event) => {
                setTask(event.currentTarget.value);
                setShown(HISTORY_PAGE);
              }}
            >
              <option value={ALL}>{t("factoryHistory.filter.all")}</option>
              <For each={props.tasks}>
                {(entry) => (
                  <option value={String(entry.itemId)}>
                    #{entry.itemId} {entry.title}
                  </option>
                )}
              </For>
            </NativeSelect>
          </Field>
          <Field label={t("factoryHistory.filter.kind")}>
            <NativeSelect
              value={kind()}
              onChange={(event) => {
                setKind(event.currentTarget.value);
                setShown(HISTORY_PAGE);
              }}
            >
              <option value={ALL}>{t("factoryHistory.filter.all")}</option>
              <For each={HISTORY_KINDS}>{(entry) => <option value={entry}>{t(KIND_KEY[entry])}</option>}</For>
            </NativeSelect>
          </Field>
        </div>

        <Show when={props.events.length > 0} fallback={<p class="fh-muted">{t("factoryHistory.empty")}</p>}>
          <Show when={matched().length > 0} fallback={<p class="fh-muted">{t("factoryHistory.filter.noMatch")}</p>}>
            <For each={groups()}>
              {(group) => (
                <section class="fh-day">
                  <h4 class="fh-day-title">
                    {format.date(new Date(group.events[0]?.at ?? group.day), { dateStyle: "full" })}
                  </h4>
                  <ol
                    class="fh-events"
                    aria-label={format.date(new Date(group.events[0]?.at ?? group.day), { dateStyle: "full" })}
                  >
                    <For each={group.events}>
                      {(entry) => (
                        <li class="fh-event" data-kind={entry.kind}>
                          <time class="fh-muted" datetime={entry.at}>
                            {when(entry.at)}
                          </time>
                          <span class="fh-badge">{t(KIND_KEY[entry.kind])}</span>
                          <span class="fh-event-actor">{name(entry.actor)}</span>
                          <Button
                            variant="link"
                            size="sm"
                            class="fh-link"
                            onClick={() => props.onOpenTask(entry.itemId)}
                          >
                            #{entry.itemId} {entry.itemTitle}
                          </Button>
                          <Show when={stageOf(entry)}>
                            {(stage) => (
                              <span>
                                {t("slpcBoard.timeline.change", {
                                  old: t(STATE_KEY[stage().from]),
                                  new: t(STATE_KEY[stage().to]),
                                })}
                              </span>
                            )}
                          </Show>
                          <Show when={interventionOf(entry)}>
                            {(done) => (
                              <span class="fh-muted">
                                {t(TYPE_KEY[done().type])} · {t(SOURCE_KEY[done().source])}
                              </span>
                            )}
                          </Show>
                          <Show when={entry.detail !== "" && entry.kind !== "stage"}>
                            <span class="fh-event-detail">{sentence(entry.detail)}</span>
                          </Show>
                          <Show when={entry.impact !== ""}>
                            <span class="fh-muted">{entry.impact}</span>
                          </Show>
                        </li>
                      )}
                    </For>
                  </ol>
                </section>
              )}
            </For>
          </Show>
          <Show when={matched().length > shown()}>
            <Button variant="outline" size="sm" onClick={() => setShown(shown() + HISTORY_PAGE)}>
              {t("factoryHistory.showMore")}
            </Button>
          </Show>
        </Show>

        <section class="fh-usage">
          <h4 class="fh-day-title">{t("factoryHistory.usage.title")}</h4>
          <Show when={shownDays().length > 0} fallback={<p class="fh-muted">{t("factoryHistory.usage.empty")}</p>}>
            <ul class="fh-usage-list">
              <For each={shownDays()}>
                {(day) => (
                  <li class="fh-usage-row">
                    <span>{format.date(new Date(day.start), { dateStyle: "medium" })}</span>
                    <span>{tokens(day.tokens)}</span>
                    <span>{money(day.costUsd)}</span>
                  </li>
                )}
              </For>
            </ul>
          </Show>
          <Show when={usedDays().length < props.usage.length}>
            <Button variant="ghost" size="xs" onClick={() => setShowAllDays(!showAllDays())}>
              {showAllDays() ? t("factoryHistory.usage.onlyUsed") : t("factoryHistory.usage.showAll")}
            </Button>
          </Show>
        </section>

        <section class="fh-intervention">
          <Show
            when={noteOpen()}
            fallback={
              <Button variant="outline" size="sm" onClick={() => setNoteOpen(true)}>
                {t("factoryHistory.note.add")}
              </Button>
            }
          >
            <Field label={t("factoryHistory.intervention.task")}>
              <NativeSelect value={writing()} onChange={(event) => setWriting(event.currentTarget.value)}>
                <option value={ALL}>{t("factoryHistory.intervention.pick")}</option>
                <For each={props.tasks}>
                  {(entry) => (
                    <option value={String(entry.itemId)}>
                      #{entry.itemId} {entry.title}
                    </option>
                  )}
                </For>
              </NativeSelect>
            </Field>
            <Show when={writingTask()}>
              {(itemId) => (
                <SlpcInterventionForm itemId={itemId()} busy={props.busy} onApply={props.onWriteIntervention} />
              )}
            </Show>
            <Button
              variant="ghost"
              size="xs"
              onClick={() => {
                setNoteOpen(false);
                setWriting(ALL);
              }}
            >
              {t("factoryHistory.note.close")}
            </Button>
          </Show>
        </section>
      </Show>
    </section>
  );
}
