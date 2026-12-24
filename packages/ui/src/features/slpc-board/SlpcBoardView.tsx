import type { SlpcListItem, SlpcState } from "@brewbot/contracts/ipc";
import { Button } from "@brewbot/ui";
import { useText } from "@brewbot/ui/text";
import type { JSX } from "@solidjs/web";
import { Match, Show, Switch } from "solid-js";
import { SlpcBoardColumns } from "./SlpcBoardColumns";

import { SlpcChannelTabs } from "./SlpcChannelTabs";
import { SlpcFilters } from "./SlpcFilters";
import { SlpcItemList } from "./SlpcItemList";
import { SlpcStateCounts } from "./SlpcStateCounts";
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
  view?: SlpcViewMode;
  onViewChange?: (view: SlpcViewMode) => void;
  columns?: readonly SlpcBoardColumn[];
  boardError?: unknown;
  onLoadMore?: (state: SlpcState) => void;
  onMove?: (item: SlpcListItem, state: SlpcState) => void;
  onDelete?: (item: SlpcListItem) => void;
  onNewRequest?: () => void;
  onNewChannel?: () => void;
  actions?: JSX.Element;
  notice?: JSX.Element;
  plan?: JSX.Element;
  detail?: JSX.Element;
  team?: JSX.Element;
  orgChart?: JSX.Element;
}

export function SlpcBoardView(props: SlpcBoardViewProps) {
  const { t, errorMessage } = useText();
  const viewMode = () => props.view ?? "list";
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
  const firstUse = () =>
    props.status === "ready" &&
    props.total === 0 &&
    isFilterEmpty(props.filter) &&
    Object.values(props.stateCounts).every((count) => count === 0);
  return (
    <section class="slpc-board">
      <header class="slpc-top">
        <h1 class="slpc-title">{t("slpcBoard.page.title")}</h1>
        <nav class="slpc-view-switch" aria-label={t("slpcBoard.view.label")}>
          {viewButton("list", t("slpcBoard.view.list"))}
          {viewButton("board", t("slpcBoard.view.board"))}
          {viewButton("team", t("slpcBoard.view.team"))}
        </nav>
        <Show when={props.actions}>{(actions) => <div class="slpc-top-tools">{actions()}</div>}</Show>
      </header>
      <div class="slpc-body">
        <div class="slpc-main">
          <Show when={props.groups.length > 0 && (!firstUse() || props.filter.channelId !== null)}>
            <SlpcChannelTabs
              groups={props.groups}
              value={props.filter.channelId}
              onChange={(channelId) => props.onFilterChange({ ...props.filter, channelId })}
            />
          </Show>
          <Show when={viewMode() !== "team"}>{props.team}</Show>
          <Show when={!firstUse() && viewMode() !== "team"}>
            <SlpcStateCounts
              stateCounts={props.stateCounts}
              pendingApproval={props.pendingApproval}
              filter={props.filter}
              onFilterChange={props.onFilterChange}
            />
            <SlpcFilters
              filter={props.filter}
              agents={props.agents}
              parents={props.parents}
              onFilterChange={props.onFilterChange}
            />
          </Show>
          {props.notice}
          <Show when={viewMode() !== "team" && props.plan}>{(plan) => <div class="slpc-plans">{plan()}</div>}</Show>
          <Switch>
            <Match when={viewMode() === "team"}>{props.orgChart}</Match>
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
              <SlpcBoardColumns
                columns={props.columns ?? []}
                agents={props.agents}
                groups={props.groups}
                onSelectItem={props.onSelectItem}
                onMove={(item, state) => props.onMove?.(item, state)}
                onLoadMore={(state) => props.onLoadMore?.(state)}
                onDelete={(item) => props.onDelete?.(item)}
              />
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
                onPage={props.onPage}
                onSelectItem={props.onSelectItem}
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
