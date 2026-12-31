import type { SlpcListItem, SlpcState } from "@brewbot/contracts/ipc";
import { Button } from "@brewbot/ui";
import { useText } from "@brewbot/ui/text";
import type { JSX } from "@solidjs/web";
import { Match, Show, Switch } from "solid-js";
import { SlpcBoardColumns } from "./SlpcBoardColumns";
import { SlpcFilters } from "./SlpcFilters";
import { SlpcItemList } from "./SlpcItemList";
import { SlpcStateCounts, type SlpcStateStage } from "./SlpcStateCounts";
import {
  EMPTY_SLPC_FILTER,
  isFilterEmpty,
  type SlpcBoardAgent,
  type SlpcBoardColumn,
  type SlpcBoardFilter,
  type SlpcBoardStatus,
  type SlpcGroupChoice,
  type SlpcParentChoice,
  type SlpcViewMode,
} from "./slpc-board-model";

export interface SlpcBoardViewProps {
  stateCounts: Readonly<Record<SlpcState, number>>;
  pendingApproval: number;
  items: readonly SlpcListItem[];
  total: number;
  page: number;
  filter: SlpcBoardFilter;
  agents: readonly SlpcBoardAgent[];
  groups: readonly SlpcGroupChoice[];
  parents: readonly SlpcParentChoice[];
  status: SlpcBoardStatus;
  error?: unknown;
  onRetry: () => void;
  onFilterChange: (filter: SlpcBoardFilter) => void;
  onPage: (page: number) => void;
  onSelectItem: (id: number) => void;
  title?: string;
  view?: SlpcViewMode;
  onViewChange?: (view: SlpcViewMode) => void;
  orgOpen?: boolean;
  projects?: JSX.Element;
  columns?: readonly SlpcBoardColumn[];
  boardError?: unknown;
  onLoadMore?: (state: SlpcState) => void;
  onMove?: (item: SlpcListItem, state: SlpcState) => void;
  onDrop?: (item: SlpcListItem) => void;
  onDelete?: (item: SlpcListItem) => void;
  onNewRequest?: () => void;
  onNewChannel?: () => void;
  actions?: JSX.Element;
  notice?: JSX.Element;
  plan?: JSX.Element;
  detail?: JSX.Element;
  team?: JSX.Element;
  orgChart?: JSX.Element;
  stage?: SlpcStateStage;
  factory?: JSX.Element;
  metrics?: JSX.Element;
}

export function SlpcBoardView(props: SlpcBoardViewProps) {
  const { t, errorMessage } = useText();
  const viewMode = () => props.view ?? "list";
  const title = () => props.title ?? t("slpcBoard.page.title");
  const viewButton = (view: SlpcViewMode, label: string) => (
    <Button
      variant="ghost"
      size="sm"
      class="slpc-view-option"
      aria-pressed={viewMode() === view ? "true" : "false"}
      onClick={() => props.onViewChange?.(view)}
    >
      {label}
    </Button>
  );
  const page = () => props.orgOpen === true || props.projects !== undefined;
  const firstUse = () =>
    props.status === "ready" &&
    props.total === 0 &&
    isFilterEmpty(props.filter) &&
    Object.values(props.stateCounts).every((count) => count === 0);
  return (
    <section class="slpc-board">
      <header class="slpc-top">
        <h1 class="slpc-title">{title()}</h1>
        <Show when={!page()}>
          <nav class="slpc-view-switch" aria-label={t("slpcBoard.view.label")}>
            {viewButton("list", t("slpcBoard.view.list"))}
            {viewButton("board", t("slpcBoard.view.board"))}
            <Show when={props.metrics !== undefined}>{viewButton("metrics", t("slpcBoard.metrics.tab"))}</Show>
          </nav>
        </Show>
        <Show when={props.actions}>{(actions) => <div class="slpc-top-tools">{actions()}</div>}</Show>
      </header>
      <div class="slpc-body">
        <div class="slpc-main">
          <Show when={!page()}>{props.team}</Show>
          <Show when={!firstUse() && !page()}>
            <div class="slpc-toolbar">
              <SlpcStateCounts
                stateCounts={props.stateCounts}
                pendingApproval={props.pendingApproval}
                filter={props.filter}
                onFilterChange={props.onFilterChange}
                stage={props.stage}
              />
              <SlpcFilters
                filter={props.filter}
                agents={props.agents}
                parents={props.parents}
                onFilterChange={props.onFilterChange}
              />
            </div>
          </Show>
          {props.notice}
          <Show when={!page() && props.plan}>{(plan) => <div class="slpc-plans">{plan()}</div>}</Show>
          <Switch>
            <Match when={props.orgOpen}>{props.orgChart}</Match>
            <Match when={props.status === "loading"}>
              <p class="slpc-state" role="status">
                {t("slpcBoard.loading")}
              </p>
            </Match>
            <Match when={props.status === "error"}>
              <div class="slpc-state" role="alert">
                <p>{errorMessage(props.error, t("slpcBoard.error.title"))}</p>
                <Button variant="outline" size="sm" onClick={() => props.onRetry()}>
                  {t("slpcBoard.retry")}
                </Button>
              </div>
            </Match>
            <Match when={props.projects}>{props.projects}</Match>
            <Match when={firstUse()}>
              <div class="slpc-empty">
                <h2>{t(props.filter.channelId === null ? "slpcBoard.firstUse.title" : "slpcBoard.channels.empty")}</h2>
                <Show when={props.filter.channelId === null}>
                  <p>{t("slpcBoard.firstUse.hint")}</p>
                </Show>
                <div class="slpc-empty-actions">
                  <Show when={props.filter.channelId === null && props.onNewChannel}>
                    <Button variant="outline" size="sm" onClick={() => props.onNewChannel?.()}>
                      {t("sidebar.new.channel")}
                    </Button>
                  </Show>
                  <Show when={props.onNewRequest}>
                    <Button size="sm" onClick={() => props.onNewRequest?.()}>
                      {t("slpcBoard.intake.title")}
                    </Button>
                  </Show>
                </div>
              </div>
            </Match>
            <Match when={viewMode() === "board" && !props.plan}>
              <Show when={props.boardError !== undefined}>
                <p class="slpc-sheet-error" role="alert">
                  {errorMessage(props.boardError, t("slpcBoard.error.title"))}
                </p>
              </Show>
              <Show
                when={props.factory ?? props.metrics}
                keyed
                fallback={
                  <SlpcBoardColumns
                    columns={props.columns ?? []}
                    agents={props.agents}
                    groups={props.groups}
                    onSelectItem={props.onSelectItem}
                    onMove={(item, state) => props.onMove?.(item, state)}
                    onLoadMore={(state) => props.onLoadMore?.(state)}
                    onDrop={props.onDrop}
                    onDelete={(item) => props.onDelete?.(item)}
                  />
                }
              >
                {(panel) => panel}
              </Show>
            </Match>
            <Match when={props.items.length === 0 && !props.plan}>
              <div class="slpc-empty">
                <h2>{t("slpcBoard.empty.title")}</h2>
                <p>{t("slpcBoard.empty.hint")}</p>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => props.onFilterChange({ ...EMPTY_SLPC_FILTER, channelId: props.filter.channelId })}
                >
                  {t("slpcBoard.filter.clear")}
                </Button>
              </div>
            </Match>
            <Match when={props.items.length > 0}>
              <SlpcItemList
                items={props.items}
                total={props.total}
                page={props.page}
                agents={props.agents}
                groups={props.groups}
                bySection={props.filter.channelId !== null}
                onPage={props.onPage}
                onSelectItem={props.onSelectItem}
                onDrop={props.onDrop}
                onDelete={props.onDelete}
              />
            </Match>
          </Switch>
        </div>
        {props.detail}
      </div>
    </section>
  );
}
