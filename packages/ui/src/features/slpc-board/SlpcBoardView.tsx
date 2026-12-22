import type { SlpcListItem, SlpcState } from "@brewbot/contracts/ipc";
import { Button } from "@brewbot/ui";
import { useText } from "@brewbot/ui/text";
import type { JSX } from "@solidjs/web";
import { Match, Show, Switch } from "solid-js";
import { SlpcFilters } from "./SlpcFilters";
import { SlpcItemList } from "./SlpcItemList";
import { SlpcStateCounts } from "./SlpcStateCounts";
import {
  EMPTY_SLPC_FILTER,
  isFilterEmpty,
  type SlpcBoardAgent,
  type SlpcBoardFilter,
  type SlpcBoardStatus,
  type SlpcGroupChoice,
  type SlpcParentChoice,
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
  onNewRequest?: () => void;
  onCreateTeam?: () => void;
  actions?: JSX.Element;
  notice?: JSX.Element;
  plan?: JSX.Element;
  detail?: JSX.Element;
}

export function SlpcBoardView(props: SlpcBoardViewProps) {
  const { t, errorMessage } = useText();
  const firstUse = () =>
    props.status === "ready" &&
    props.total === 0 &&
    isFilterEmpty(props.filter) &&
    Object.values(props.stateCounts).every((count) => count === 0);
  return (
    <section class="slpc-board">
      <header class="slpc-top">
        <h1 class="slpc-title">{t("slpcBoard.page.title")}</h1>
        <Show when={props.actions}>{(actions) => <div class="slpc-top-tools">{actions()}</div>}</Show>
      </header>
      <div class="slpc-body">
        <div class="slpc-main">
          <Show when={!firstUse()}>
            <SlpcStateCounts
              stateCounts={props.stateCounts}
              pendingApproval={props.pendingApproval}
              filter={props.filter}
              onFilterChange={props.onFilterChange}
            />
            <SlpcFilters
              filter={props.filter}
              agents={props.agents}
              groups={props.groups}
              parents={props.parents}
              onFilterChange={props.onFilterChange}
            />
          </Show>
          {props.notice}
          <Show when={props.plan}>{(plan) => <div class="slpc-plans">{plan()}</div>}</Show>
          <Switch>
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
                <h2>{t("slpcBoard.firstUse.title")}</h2>
                <p>{t("slpcBoard.firstUse.hint")}</p>
                <div class="slpc-empty-actions">
                  <Show when={props.onCreateTeam}>
                    <Button variant="outline" size="sm" onClick={() => props.onCreateTeam?.()}>
                      {t("slpcBoard.firstUse.createTeam")}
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
            <Match when={props.items.length === 0 && !props.plan}>
              <div class="slpc-empty">
                <h2>{t("slpcBoard.empty.title")}</h2>
                <p>{t("slpcBoard.empty.hint")}</p>
                <Button variant="outline" size="sm" onClick={() => props.onFilterChange(EMPTY_SLPC_FILTER)}>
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
              />
            </Match>
          </Switch>
        </div>
        {props.detail}
      </div>
    </section>
  );
}
