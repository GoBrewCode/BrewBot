import type { SlpcListItem, SlpcState } from "@brewbot/contracts/ipc";
import {
  moveCard,
  SLPC_BOARD_STATES,
  type SlpcBoardColumn,
  type SlpcBoardFilter,
} from "@brewbot/ui/features/slpc-board/slpc-board-model";
import { createSignal } from "solid-js";
import { toItemsInput } from "./slpc-board-controller";
import type { SlpcBoardHost } from "./slpc-board-port";

export type SlpcBoardColumnsPort = Pick<SlpcBoardHost, "items" | "onChanged">;

const COLUMN_STATES: readonly SlpcState[] = [...SLPC_BOARD_STATES, "Removed"];

export function createSlpcBoardColumns(
  port: SlpcBoardColumnsPort,
  filter: () => SlpcBoardFilter,
  active: () => boolean,
) {
  const [columns, setColumns] = createSignal<readonly SlpcBoardColumn[]>([]);
  const [error, setError] = createSignal<unknown>();
  let disposed = false;
  let run = 0;

  const statesNow = (): readonly SlpcState[] => {
    const picked = filter().state;
    return picked === null ? COLUMN_STATES : [picked];
  };

  function patch(state: SlpcState, change: Partial<SlpcBoardColumn>): void {
    setColumns((current) => current.map((column) => (column.state === state ? { ...column, ...change } : column)));
  }

  async function reload(): Promise<void> {
    const generation = ++run;
    await Promise.resolve();
    if (disposed || generation !== run || !active()) return;
    const states = statesNow();
    setColumns((current) =>
      states.map((state) => ({
        ...(current.find((column) => column.state === state) ?? { state, items: [], total: 0, page: 1 }),
        loading: true,
      })),
    );
    let failure: unknown;
    await Promise.all(
      states.map(async (state) => {
        try {
          const result = await port.items(toItemsInput({ ...filter(), state }, 1));
          if (disposed || generation !== run) return;
          patch(state, { items: result.items, total: result.total, page: result.page, loading: false });
        } catch (caught) {
          if (disposed || generation !== run) return;
          failure = caught;
          patch(state, { loading: false });
        }
      }),
    );
    if (!disposed && generation === run) setError(failure);
  }

  async function loadMore(state: SlpcState): Promise<void> {
    const column = columns().find((candidate) => candidate.state === state);
    if (column === undefined || column.loading) return;
    const generation = run;
    patch(state, { loading: true });
    try {
      const result = await port.items(toItemsInput({ ...filter(), state }, column.page + 1));
      if (disposed || generation !== run) return;
      setColumns((current) =>
        current.map((candidate) => {
          if (candidate.state !== state) return candidate;
          const seen = new Set(candidate.items.map((item) => item.id));
          const added = result.items.filter((item) => !seen.has(item.id));
          return {
            ...candidate,
            items: [...candidate.items, ...added],
            total: result.total,
            page: result.page,
            loading: false,
          };
        }),
      );
    } catch (caught) {
      if (disposed || generation !== run) return;
      setError(caught);
      patch(state, { loading: false });
    }
  }

  async function move(item: SlpcListItem, state: SlpcState, commit: () => Promise<unknown>): Promise<void> {
    const from = item.state;
    setError(undefined);
    setColumns((current) => moveCard(current, item.id, from, state, { ...item, state, allowedNextStates: [] }));
    try {
      await commit();
    } catch (caught) {
      if (disposed) return;
      setColumns((current) => moveCard(current, item.id, state, from, item));
      setError(caught);
    }
  }

  const stopListening = port.onChanged(() => void reload());

  return {
    columns,
    error,
    reload,
    loadMore,
    move,
    dispose(): void {
      disposed = true;
      stopListening();
    },
  };
}
