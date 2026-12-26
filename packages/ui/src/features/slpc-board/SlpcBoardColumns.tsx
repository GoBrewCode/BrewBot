import { SLPC_STATES, type SlpcListItem, type SlpcState } from "@brewbot/contracts/ipc";
import { Badge, Button } from "@brewbot/ui";
import { useText } from "@brewbot/ui/text";
import { createSignal, For, Show } from "solid-js";
import { ItemFlags, ItemProgress, Owner, TONE_VARIANT } from "./SlpcItemList";
import { SlpcItemMenu } from "./SlpcItemMenu";
import { beginCardDrag } from "./slpc-board-drag";
import {
  canMoveTo,
  type SlpcBoardAgent,
  type SlpcBoardColumn,
  type SlpcGroupChoice,
  STATE_KEY,
  stateTone,
  TYPE_KEY,
} from "./slpc-board-model";

export interface SlpcBoardColumnsProps {
  columns: readonly SlpcBoardColumn[];
  agents: readonly SlpcBoardAgent[];
  groups: readonly SlpcGroupChoice[];
  onSelectItem: (id: number) => void;
  onMove: (item: SlpcListItem, state: SlpcState) => void;
  onLoadMore: (state: SlpcState) => void;
  onDrop?: (item: SlpcListItem) => void;
  onDelete: (item: SlpcListItem) => void;
}

export function SlpcBoardColumns(props: SlpcBoardColumnsProps) {
  const { t, format } = useText();
  const [dragged, setDragged] = createSignal<SlpcListItem | null>(null);
  const [over, setOver] = createSignal<SlpcState | null>(null);
  let justDragged = false;
  const groupName = (channelId: string | null) =>
    props.groups.find((group) => group.id === channelId)?.name ?? t("slpcBoard.group.none");

  function startDrag(item: SlpcListItem, card: HTMLElement, event: PointerEvent): void {
    beginCardDrag(event, card, {
      canDrop: (state) => canMoveTo(item, state),
      onStart: () => {
        justDragged = true;
        setDragged(item);
      },
      onHover: (state) => setOver(state !== null && canMoveTo(item, state) ? state : null),
      onDrop: (state) => props.onMove(item, state),
      onEnd: () => {
        setDragged(null);
        setOver(null);
        setTimeout(() => {
          justDragged = false;
        }, 0);
      },
    });
  }

  function renderCard(item: () => SlpcListItem) {
    const moves = () => SLPC_STATES.filter((state) => canMoveTo(item(), state));
    return (
      <li class="slpc-card" data-dragging={dragged()?.id === item().id ? "" : undefined}>
        <Button
          variant="ghost"
          class="slpc-card-main"
          onPointerDown={(event: PointerEvent) => {
            const card = event.currentTarget instanceof HTMLElement ? event.currentTarget.closest("li") : null;
            if (card) startDrag(item(), card, event);
          }}
          onClick={() => {
            if (!justDragged) props.onSelectItem(item().id);
          }}
        >
          <span class="slpc-card-top">
            <span class="slpc-item-id">#{format.number(item().id)}</span>
            <span class="slpc-item-type">{t(TYPE_KEY[item().type])}</span>
          </span>
          <span class="slpc-card-title">{item().title}</span>
          <span class="slpc-card-meta">
            <ItemProgress item={item()} />
            <ItemFlags item={item()} />
          </span>
          <span class="slpc-card-foot">
            <Owner item={item()} agents={props.agents} />
            <span class="slpc-item-group">{groupName(item().channelId)}</span>
          </span>
        </Button>
        <SlpcItemMenu
          item={item()}
          moves={moves()}
          onMove={(state) => props.onMove(item(), state)}
          onDrop={props.onDrop && (() => props.onDrop?.(item()))}
          onDelete={() => props.onDelete(item())}
        />
      </li>
    );
  }

  return (
    <div class="slpc-board-columns">
      <For each={props.columns} keyed={(column) => column.state}>
        {(column) => {
          const accepts = () => {
            const item = dragged();
            return item === null ? null : canMoveTo(item, column().state);
          };
          return (
            <section
              class="slpc-column"
              data-board-state={column().state}
              data-accept={accepts() === null ? undefined : accepts() ? "yes" : "no"}
              data-over={over() === column().state ? "" : undefined}
              aria-label={t(STATE_KEY[column().state])}
            >
              <header class="slpc-column-header">
                <Badge variant={TONE_VARIANT[stateTone(column().state)]}>{t(STATE_KEY[column().state])}</Badge>
                <span class="slpc-count-number">{format.number(column().total)}</span>
              </header>
              <ul class="slpc-column-cards">
                <For each={column().items} keyed={(item) => item.id}>
                  {renderCard}
                </For>
              </ul>
              <Show when={column().items.length === 0 && !column().loading}>
                <p class="slpc-muted">{t("slpcBoard.board.empty")}</p>
              </Show>
              <Show when={column().items.length < column().total}>
                <Button
                  variant="outline"
                  size="sm"
                  class="slpc-column-more"
                  onClick={() => props.onLoadMore(column().state)}
                >
                  {t("slpcBoard.board.loadMore")}
                </Button>
              </Show>
            </section>
          );
        }}
      </For>
    </div>
  );
}
