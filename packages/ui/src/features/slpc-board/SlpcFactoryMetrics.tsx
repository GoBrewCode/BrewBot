import type { AgentTasksSnapshot, SlpcListItem } from "@brewbot/contracts/ipc";
import { Badge, Button, NativeSelect } from "@brewbot/ui";
import { useText } from "@brewbot/ui/text";
import { type ComponentProps, createSignal, For, onSettled, Show } from "solid-js";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type TooltipContentProps,
  XAxis,
  YAxis,
} from "../../chart";
import { observeOnScreen } from "../../on-screen";
import { TONE_VARIANT } from "./SlpcItemList";
import { pickOption, type SlpcBoardAgent } from "./slpc-board-model";
import {
  busyBots,
  concurrentLimit,
  createdFinishedSeries,
  EMPTY_RUNS_FILTER,
  filterRuns,
  RUN_STATE_KEY,
  RUN_STATES,
  type RunState,
  type RunsFilter,
  runOf,
} from "./slpc-metrics";

const CHART_DAYS = 14;

const RUN_TONE: Record<RunState, (typeof TONE_VARIANT)[keyof typeof TONE_VARIANT]> = {
  running: TONE_VARIANT.info,
  queued: TONE_VARIANT.neutral,
  done: TONE_VARIANT.success,
  failed: TONE_VARIANT.danger,
};

const CHART_DAY_MS = 24 * 60 * 60 * 1000;

export interface SlpcFactoryMetricsProps {
  items: readonly SlpcListItem[];
  agents: readonly SlpcBoardAgent[];
  /** Live agent task snapshots by bot id, for the concurrent run limit. */
  botSnapshots: Readonly<Record<string, AgentTasksSnapshot | undefined>>;
}

const ALL = "__all__";

function MetricsFilterSelect(props: {
  name: string;
  allLabel: string;
  value: string | null;
  choices: readonly { value: string; label: string }[];
  onChange: (value: string | null) => void;
}) {
  const current = () => props.value ?? ALL;
  return (
    <NativeSelect
      class="slpc-metrics-filter"
      aria-label={props.name}
      value={current()}
      onChange={(event) => {
        const next = event.currentTarget.value;
        if (next === current()) return;
        props.onChange(next === ALL ? null : next);
      }}
    >
      <option value={ALL}>{props.allLabel}</option>
      <For each={props.choices}>{(choice) => <option value={choice.value}>{choice.label}</option>}</For>
    </NativeSelect>
  );
}

/** The metrics screen of one factory: concurrent bots, created/finished chart, filtered runs. */
export function SlpcFactoryMetrics(props: SlpcFactoryMetricsProps) {
  const { format } = useText();
  const { t } = useText().resolve();
  const [filter, setFilter] = createSignal<RunsFilter>(EMPTY_RUNS_FILTER);
  const patchFilter = (patch: Partial<RunsFilter>) => setFilter({ ...filter(), ...patch });
  const botName = (agentId: string) => props.agents.find((agent) => agent.id === agentId)?.name ?? null;
  const runs = () => props.items.map((item) => runOf(item, botName));
  const shown = () => filterRuns(runs(), filter());
  const busy = () => busyBots(props.items, props.agents);
  const limit = () => concurrentLimit(props.botSnapshots);
  const series = () => createdFinishedSeries(props.items, CHART_DAYS);
  const chartRows = () =>
    series().map((row) => ({
      day: row.day,
      created: row.created,
      finished: row.finished,
      label: format.date(new Date(`${row.day}T00:00:00.000Z`), { month: "short", day: "numeric", timeZone: "UTC" }),
    }));
  const botChoices = () => props.agents.map((agent) => ({ value: agent.id, label: agent.name }));
  const stateChoices = () =>
    RUN_STATES.map((state) => ({
      value: state,
      label: t(RUN_STATE_KEY[state]),
    }));
  const pickSince = (days: number | null) => {
    if (days === null) return null;
    return new Date(Date.now() - (days - 1) * CHART_DAY_MS).toISOString().slice(0, 10);
  };
  const dayChoices = () => [
    { value: "1", label: t("slpcBoard.metrics.today") },
    { value: "7", label: t("slpcBoard.metrics.last7") },
    { value: "30", label: t("slpcBoard.metrics.last30") },
  ];
  let chartPlaceholder: HTMLDivElement | undefined;
  const [chartSeen, setChartSeen] = createSignal(typeof IntersectionObserver === "undefined");
  onSettled(() => {
    if (!chartPlaceholder) return;
    let stop: (() => void) | undefined;
    let seen = false;
    stop = observeOnScreen(chartPlaceholder, (visible) => {
      if (!visible) return;
      seen = true;
      stop?.();
      setChartSeen(true);
    });
    if (seen) stop();
    return () => stop?.();
  });
  const tooltipSeries = () => (key: string) => ({
    name: key === "created" ? t("slpcBoard.metrics.chart.created") : t("slpcBoard.metrics.chart.finished"),
  });
  const axisFormatter = (value: unknown) => format.compact(Number(value));
  const tickFormatter = (value: unknown) => String(value);
  const chartProps: ComponentProps<typeof AreaChart> = { data: chartRows() };

  return (
    <div class="slpc-metrics">
      <section class="slpc-metrics-summary">
        <h3>{t("slpcBoard.metrics.concurrent.label")}</h3>
        <p class="slpc-metrics-big">
          {format.number(busy().length)}
          <span class="slpc-muted">{t("slpcBoard.metrics.concurrent.of", { total: String(props.agents.length) })}</span>
        </p>
        <Show when={busy().length > 0}>
          <ul class="slpc-metrics-bots">
            <For each={busy()} keyed={(bot) => bot.id}>
              {(bot) => <li>{bot().name}</li>}
            </For>
          </ul>
        </Show>
        <Show when={limit() > 0}>
          <p class="slpc-metrics-limit">{t("slpcBoard.metrics.concurrent.limit", { limit: format.number(limit()) })}</p>
        </Show>
      </section>
      <section class="slpc-metrics-chart">
        <h3>{t("slpcBoard.metrics.chart.label", { days: String(CHART_DAYS) })}</h3>
        <Show
          when={chartSeen()}
          fallback={<div ref={(el) => (chartPlaceholder = el)} style={{ height: "300px" }} aria-busy="true" />}
        >
          <ChartContainer label={t("slpcBoard.metrics.chart.description")}>
            <AreaChart
              {...chartProps}
              margin={{ top: 8, right: 0, bottom: 0, left: 0 }}
              accessibilityLayer
              role="img"
              tabIndex={0}
              aria-label={t("slpcBoard.metrics.chart.description")}
            >
              <CartesianGrid vertical={false} stroke="var(--brewbot-border)" />
              <XAxis
                dataKey="label"
                tickLine={false}
                axisLine={false}
                minTickGap={24}
                tickMargin={10}
                stroke="var(--brewbot-text-muted)"
                tickFormatter={tickFormatter}
              />
              <YAxis
                tickLine={false}
                axisLine={false}
                width="auto"
                tickCount={5}
                allowDecimals={false}
                stroke="var(--brewbot-text-muted)"
                tickFormatter={axisFormatter}
              />
              <ChartTooltip
                cursor={true}
                content={(contentProps: TooltipContentProps) => (
                  <ChartTooltipContent
                    {...contentProps}
                    formatValue={(value) => format.number(value)}
                    series={tooltipSeries()}
                    total={true}
                  />
                )}
              />
              <Area
                dataKey="created"
                stroke="var(--brewbot-accent)"
                fill="var(--brewbot-accent)"
                fillOpacity={0.15}
                isAnimationActive={false}
              />
              <Area
                dataKey="finished"
                stroke="var(--brewbot-success)"
                fill="var(--brewbot-success)"
                fillOpacity={0.15}
                isAnimationActive={false}
              />
            </AreaChart>
          </ChartContainer>
        </Show>
      </section>
      <section class="slpc-metrics-runs">
        <header class="slpc-metrics-runs-head">
          <h3>{t("slpcBoard.metrics.runs.label")}</h3>
          <div class="slpc-metrics-filters" role="toolbar" aria-label={t("slpcBoard.metrics.filters.label")}>
            <MetricsFilterSelect
              name={t("slpcBoard.metrics.filter.bot")}
              allLabel={t("slpcBoard.filter.any")}
              value={filter().botId}
              choices={botChoices()}
              onChange={(botId) => patchFilter({ botId })}
            />
            <MetricsFilterSelect
              name={t("slpcBoard.metrics.filter.state")}
              allLabel={t("slpcBoard.filter.any")}
              value={filter().state}
              choices={stateChoices()}
              onChange={(state) => {
                if (state === null || state === undefined) {
                  patchFilter({ state: null });
                  return;
                }
                patchFilter({ state: pickOption(RUN_STATES, state ?? "") });
              }}
            />
            <MetricsFilterSelect
              name={t("slpcBoard.metrics.filter.time")}
              allLabel={t("slpcBoard.filter.any")}
              value={filter().since}
              choices={dayChoices()}
              onChange={(days) => patchFilter({ since: days === null ? null : pickSince(Number(days)) })}
            />
            <Show when={filter().botId !== null || filter().state !== null || filter().since !== null}>
              <Button variant="ghost" size="sm" onClick={() => setFilter(EMPTY_RUNS_FILTER)}>
                {t("slpcBoard.filter.clear")}
              </Button>
            </Show>
          </div>
        </header>
        <div class="slpc-metrics-table-wrap">
          <table class="slpc-metrics-table">
            <thead>
              <tr>
                <th scope="col">{t("slpcBoard.metrics.runs.item")}</th>
                <th scope="col">{t("slpcBoard.metrics.runs.bot")}</th>
                <th scope="col">{t("slpcBoard.metrics.runs.state")}</th>
                <th scope="col">{t("slpcBoard.metrics.runs.started")}</th>
              </tr>
            </thead>
            <tbody>
              <For each={shown()} keyed={(run) => run.itemId}>
                {(run) => (
                  <tr>
                    <td>
                      <span class="slpc-item-id">#{format.number(run().itemId)}</span> {run().title}
                    </td>
                    <td>{run().botName ?? t("slpcBoard.owner.none")}</td>
                    <td>
                      <Badge variant={RUN_TONE[run().state]}>{t(RUN_STATE_KEY[run().state])}</Badge>
                    </td>
                    <td>{format.date(new Date(run().startedAt), { month: "short", day: "numeric" })}</td>
                  </tr>
                )}
              </For>
            </tbody>
          </table>
          <Show when={shown().length === 0}>
            <p class="slpc-muted">{t("slpcBoard.metrics.runs.empty")}</p>
          </Show>
        </div>
      </section>
    </div>
  );
}
