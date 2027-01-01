import type { ProjectActivity, ProjectCell, ProjectTaskProgress, SlpcListItem } from "@brewbot/contracts/ipc";
import { Badge, Button, Input } from "@brewbot/ui";
import { useText } from "@brewbot/ui/text";
import { createMemo, createSignal, For, Show } from "solid-js";
import type { SlpcBoardAgent } from "../../slpc-board/slpc-board-model";
import {
  barPercents,
  CELL_KEY,
  type CellFilter,
  COLUMN_KEY,
  GRID_COLUMNS,
  gridSlots,
  kindCounts,
  matchesCell,
  statusOfCell,
} from "./factory-project-model";

export interface FactoryProjectCommitsProps {
  activity: ProjectActivity | null;
  bots: readonly SlpcBoardAgent[];
  tasks: readonly SlpcListItem[];
  progress: ReadonlyMap<number, ProjectTaskProgress>;
  onOpenTask: (itemId: number) => void;
}

const FILTERS: readonly CellFilter[] = ["all", "running", "commit", "error"];
const FILTER_KEY = {
  all: "factoryProject.table.filterAll",
  running: "factoryProject.table.filterRunning",
  commit: "factoryProject.table.filterCommit",
  error: "factoryProject.table.filterError",
} as const satisfies Record<CellFilter, string>;
const MOVE_KEYS: Record<string, number> = {
  ArrowRight: 1,
  ArrowLeft: -1,
  ArrowDown: GRID_COLUMNS,
  ArrowUp: -GRID_COLUMNS,
};

export function FactoryProjectCommits(props: FactoryProjectCommitsProps) {
  const { t, format } = useText();
  const [unit, setUnit] = createSignal<"hour" | "day">("hour");
  const [filter, setFilter] = createSignal<CellFilter>("all");
  const [query, setQuery] = createSignal("");
  const [focusIndex, setFocusIndex] = createSignal(0);
  const [hint, setHint] = createSignal<number | null>(null);
  const [selectedId, setSelectedId] = createSignal<string | null>(null);
  const cells = () => props.activity?.cells ?? [];
  const slots = () => gridSlots(cells());
  const counts = () => kindCounts(cells());
  const botName = (agentId: string) => props.bots.find((bot) => bot.id === agentId)?.name ?? agentId;
  const time = (at: string) => format.date(new Date(at), { hour: "2-digit", minute: "2-digit" });
  const taskById = createMemo(() => new Map(props.tasks.map((item) => [item.id, item] as const)));
  const rows = createMemo(() => cells().filter((cell) => matchesCell(cell, filter(), query(), botName(cell.agentId))));
  const bars = () => barPercents(unit() === "hour" ? (props.activity?.hourly ?? []) : (props.activity?.daily ?? []));
  const trend = () => barPercents(props.activity?.hourly ?? []);
  const cellEls: (HTMLButtonElement | undefined)[] = [];
  const rowEls = new Map<string, HTMLTableRowElement>();
  const chartLabel = () =>
    unit() === "hour" ? t("factoryProject.chart.titleHour") : t("factoryProject.chart.titleDay");

  const legend = () => {
    const current = counts();
    return [
      { kind: "commit", label: t(CELL_KEY.commit), count: current.commit },
      { kind: "running", label: t(CELL_KEY.running), count: current.running },
      { kind: "error", label: t(CELL_KEY.error), count: current.error },
      { kind: "open", label: t(CELL_KEY.open), count: current.open },
      { kind: "unused", label: t("factoryProject.legend.unused"), count: null },
    ];
  };

  function cellLabel(cell: ProjectCell | null, index: number): string {
    if (cell === null) return `${t("factoryProject.legend.unused")} ${index + 1}`;
    return t("factoryProject.cell.summary", {
      kind: t(CELL_KEY[cell.kind]),
      bot: botName(cell.agentId),
      id: String(cell.itemId),
      title: cell.itemTitle,
      time: time(cell.at),
    });
  }

  function hintText(): string {
    const index = hint();
    const cell = index === null ? null : (slots()[index] ?? null);
    if (cell === null) return "";
    return t("factoryProject.cell.detail", {
      bot: botName(cell.agentId),
      id: String(cell.itemId),
      title: cell.itemTitle,
      time: time(cell.at),
      message: cell.subject ?? t("factoryProject.cell.noMessage"),
    });
  }

  function statusLabel(cell: ProjectCell): string {
    const status = statusOfCell(cell, props.progress, taskById());
    if (status === "error") return t(CELL_KEY.error);
    return status === null ? "--" : t(COLUMN_KEY[status]);
  }

  function openCell(cell: ProjectCell) {
    setSelectedId(cell.id);
    if (!rows().some((row) => row.id === cell.id)) {
      setFilter("all");
      setQuery("");
    }
    const behavior = matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
    requestAnimationFrame(() => rowEls.get(cell.id)?.scrollIntoView({ block: "nearest", behavior }));
    props.onOpenTask(cell.itemId);
  }

  function moveFocus(event: KeyboardEvent) {
    let next: number | null = null;
    if (event.key === "Home") next = focusIndex() - (focusIndex() % GRID_COLUMNS);
    else if (event.key === "End") next = focusIndex() - (focusIndex() % GRID_COLUMNS) + GRID_COLUMNS - 1;
    else {
      const step = MOVE_KEYS[event.key];
      if (step !== undefined) next = Math.min(slots().length - 1, Math.max(0, focusIndex() + step));
    }
    if (next === null) return;
    event.preventDefault();
    setFocusIndex(next);
    cellEls[next]?.focus();
  }

  return (
    <div class="fp-commits">
      <div class="fp-section-head">
        <h3 class="fp-section-title">{t("factoryProject.commits.heading")}</h3>
      </div>
      <div class="fp-commits-body">
        <div class="fp-stats">
          <div class="fp-stat">
            <span class="fp-stat-value">
              {props.activity
                ? `${format.number(props.activity.running)} / ${format.number(props.activity.threadLimit)}`
                : "--"}
            </span>
            <span class="fp-stat-label">
              {t("factoryProject.stat.threadsLabel", {
                limit: props.activity ? format.number(props.activity.threadLimit) : "--",
              })}
            </span>
          </div>
          <div class="fp-stat">
            <span class="fp-stat-value">{props.activity ? format.number(props.activity.commits24h) : "--"}</span>
            <span class="fp-stat-label">{t("factoryProject.stat.commits")}</span>
            <span class="fp-trend" aria-hidden="true">
              <For each={trend()}>{(height) => <span style={{ height: `${height}%` }} />}</For>
            </span>
          </div>
          <div class="fp-stat">
            <span class="fp-stat-value">{props.activity ? format.number(props.activity.doneToday) : "--"}</span>
            <span class="fp-stat-label">{t("factoryProject.stat.done")}</span>
          </div>
        </div>

        <ul class="fp-legend">
          <For each={legend()}>
            {(row) => (
              <li class="fp-legend-item" data-kind={row.kind}>
                <span class="fp-swatch" aria-hidden="true" />
                {row.count === null
                  ? row.label
                  : t("factoryProject.legend.count", { label: row.label, count: format.number(row.count) })}
              </li>
            )}
          </For>
        </ul>

        <div class="fp-grid" style={{ "--fp-grid-columns": String(GRID_COLUMNS) }}>
          <For each={slots()}>
            {(cell, index) => (
              <Button
                variant="ghost"
                size="sm"
                ref={(el) => {
                  cellEls[index()] = el;
                }}
                class="fp-cell"
                data-kind={cell?.kind ?? "unused"}
                data-selected={cell && cell.id === selectedId() ? "" : undefined}
                tabindex={index() === focusIndex() ? 0 : -1}
                aria-label={cellLabel(cell, index())}
                aria-disabled={cell === null ? "true" : undefined}
                onKeyDown={moveFocus}
                onFocus={() => {
                  setFocusIndex(index());
                  setHint(index());
                }}
                onBlur={() => setHint(null)}
                onPointerEnter={() => setHint(index())}
                onPointerLeave={() => setHint(null)}
                onClick={() => {
                  if (cell) openCell(cell);
                }}
              />
            )}
          </For>
        </div>
        <p class="fp-cell-detail" aria-hidden="true">
          {hintText()}
        </p>

        <div class="fp-chart-wrap">
          <div class="fp-chart-head">
            <h4 class="fp-chart-title">{chartLabel()}</h4>
            <fieldset class="fp-segment fp-chart-unit">
              <legend class="fp-sr-only">{chartLabel()}</legend>
              <Button
                variant="ghost"
                size="sm"
                aria-pressed={unit() === "hour" ? "true" : "false"}
                onClick={() => setUnit("hour")}
              >
                {t("factoryProject.chart.hour")}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                aria-pressed={unit() === "day" ? "true" : "false"}
                onClick={() => setUnit("day")}
              >
                {t("factoryProject.chart.day")}
              </Button>
            </fieldset>
          </div>
          <div class="fp-chart" role="img" aria-label={chartLabel()}>
            <For each={bars()}>{(height) => <span class="fp-bar" style={{ height: `${height}%` }} />}</For>
          </div>
        </div>

        <div class="fp-table-tools">
          <fieldset class="fp-segment">
            <legend class="fp-sr-only">{t("factoryProject.table.label")}</legend>
            <For each={FILTERS}>
              {(option) => (
                <Button
                  variant="ghost"
                  size="sm"
                  aria-pressed={filter() === option ? "true" : "false"}
                  onClick={() => setFilter(option)}
                >
                  {t(FILTER_KEY[option])}
                </Button>
              )}
            </For>
          </fieldset>
          <Input
            type="search"
            class="fp-search"
            value={query()}
            placeholder={t("factoryProject.table.search")}
            aria-label={t("factoryProject.table.search")}
            onInput={(event) => setQuery(event.currentTarget.value)}
          />
        </div>

        <div class="fp-table-wrap">
          <table class="fp-table" aria-label={t("factoryProject.table.label")}>
            <thead>
              <tr>
                <th scope="col" class="fp-col-time">
                  {t("factoryProject.table.time")}
                </th>
                <th scope="col" class="fp-col-bot">
                  {t("factoryProject.table.bot")}
                </th>
                <th scope="col" class="fp-col-task">
                  {t("factoryProject.table.task")}
                </th>
                <th scope="col" class="fp-col-commit">
                  {t("factoryProject.table.commit")}
                </th>
                <th scope="col" class="fp-col-diff">
                  {t("factoryProject.table.diff")}
                </th>
                <th scope="col" class="fp-col-status">
                  {t("factoryProject.table.status")}
                </th>
              </tr>
            </thead>
            <tbody>
              <For each={rows()}>
                {(cell) => {
                  const status = () => statusOfCell(cell, props.progress, taskById());
                  return (
                    <tr
                      ref={(el) => {
                        rowEls.set(cell.id, el);
                      }}
                      data-selected={cell.id === selectedId() ? "" : undefined}
                      data-kind={cell.kind}
                    >
                      <td class="fp-col-time">{time(cell.at)}</td>
                      <td class="fp-col-bot">{botName(cell.agentId)}</td>
                      <td class="fp-col-task">
                        <Button
                          variant="link"
                          size="sm"
                          class="fp-link"
                          title={`${botName(cell.agentId)} · #${cell.itemId} ${cell.itemTitle}`}
                          onClick={() => props.onOpenTask(cell.itemId)}
                        >
                          #{cell.itemId} {cell.itemTitle}
                        </Button>
                      </td>
                      <td class={cell.sha ? "fp-mono fp-col-commit" : "fp-col-commit"}>
                        {cell.sha ? cell.sha.slice(0, 7) : "--"}
                      </td>
                      <td class="fp-col-diff">
                        <Show when={cell.sha !== null && cell.added !== null && cell.removed !== null} fallback="--">
                          <span class="fp-add">+{format.number(cell.added ?? 0)}</span>{" "}
                          <span class="fp-del">−{format.number(cell.removed ?? 0)}</span>
                        </Show>
                      </td>
                      <td class="fp-col-status">
                        <Show when={status() !== null} fallback="--">
                          <Badge variant="secondary" class="fp-status-pill" title={statusLabel(cell)}>
                            {statusLabel(cell)}
                          </Badge>
                        </Show>
                      </td>
                    </tr>
                  );
                }}
              </For>
            </tbody>
          </table>
          <Show when={rows().length === 0}>
            <p class="fp-muted">{t("factoryProject.table.empty")}</p>
          </Show>
        </div>
      </div>
    </div>
  );
}
