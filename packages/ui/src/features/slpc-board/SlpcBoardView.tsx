import type { SlpcRoom, SlpcWorkItem } from "@brewbot/contracts/ipc";
import { Button } from "@brewbot/ui";
import { useText } from "@brewbot/ui/text";
import type { JSX } from "@solidjs/web";
import { Match, Show, Switch } from "solid-js";
import { SlpcFilters } from "./SlpcFilters";
import { SlpcItemList } from "./SlpcItemList";
import { SlpcRooms } from "./SlpcRooms";
import type { SlpcBoardAgent, SlpcBoardFilter, SlpcBoardStatus } from "./slpc-board-model";

export interface SlpcBoardViewProps {
  rooms: readonly SlpcRoom[];
  items: readonly SlpcWorkItem[];
  total: number;
  page: number;
  filter: SlpcBoardFilter;
  selectedRoomId: number | null;
  agents: readonly SlpcBoardAgent[];
  status: SlpcBoardStatus;
  /** The load error; shown as text when `status` is "error". */
  error?: unknown;
  onRetry: () => void;
  onSelectRoom: (id: number | null) => void;
  onFilterChange: (filter: SlpcBoardFilter) => void;
  onPage: (page: number) => void;
  onSelectItem: (id: number) => void;
  /** Buttons for the top bar, such as "New room" and "New request". Added by a later group. */
  actions?: JSX.Element;
  /** The item detail sheet. Added by a later group. */
  detail?: JSX.Element;
}

export function SlpcBoardView(props: SlpcBoardViewProps) {
  const { t, errorMessage } = useText();
  return (
    <section class="slpc-board">
      <header class="slpc-top">
        <h1 class="slpc-title">{t("slpcBoard.page.title")}</h1>
        <Show when={props.actions} keyed>
          {(actions) => <div class="slpc-top-tools">{actions}</div>}
        </Show>
      </header>
      <div class="slpc-body">
        <SlpcRooms rooms={props.rooms} selectedRoomId={props.selectedRoomId} onSelectRoom={props.onSelectRoom} />
        <div class="slpc-main">
          <SlpcFilters filter={props.filter} agents={props.agents} onFilterChange={props.onFilterChange} />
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
            <Match when={props.items.length === 0}>
              <div class="slpc-empty">
                <h2>{t("slpcBoard.empty.title")}</h2>
                <p>{t("slpcBoard.empty.hint")}</p>
              </div>
            </Match>
            <Match when={props.items.length > 0}>
              <SlpcItemList
                items={props.items}
                total={props.total}
                page={props.page}
                agents={props.agents}
                onPage={props.onPage}
                onSelectItem={props.onSelectItem}
              />
            </Match>
          </Switch>
        </div>
      </div>
      {props.detail}
    </section>
  );
}
