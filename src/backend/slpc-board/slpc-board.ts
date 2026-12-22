import {
  DEFAULT_SLPC_BOARD_SETTINGS,
  type SlpcApplyResult,
  type SlpcBoardSettings,
  type SlpcChange,
} from "@brewbot/contracts/ipc";
import { sourceText } from "@brewbot/i18n/source";
import { Context, Effect, Exit, Layer, ManagedRuntime } from "effect";
import type { BrewBotDatabase } from "../brewbot-database";
import { SlpcBoardError, type SlpcBoardOperations, type SlpcBoardSettingsStore } from "./slpc-board-handle";
import { SlpcStore, SlpcStoreError } from "./slpc-store";

export interface SlpcBoardDependencies {
  database: Pick<BrewBotDatabase, "connection">;
  /** Called after each change that the store accepted, and after the switch changes. */
  changed: () => void;
  now?: () => Date;
  settings?: SlpcBoardSettingsStore;
}

export type SlpcBoardHandle = SlpcBoardOperations & {
  /** Sync read of the switch, for the agent tool to answer `error.slpc.off` (R-SB-07). */
  enabled(): boolean;
  close(): Effect.Effect<void>;
};

function attempt<A>(work: () => A): Effect.Effect<A, SlpcBoardError> {
  return Effect.try({ try: work, catch: (cause) => cause }).pipe(
    Effect.catch((cause) =>
      cause instanceof SlpcStoreError
        ? Effect.fail(new SlpcBoardError({ code: cause.code, message: sourceText(cause.code) }))
        : Effect.die(cause),
    ),
  );
}

function memorySettings(): SlpcBoardSettingsStore {
  let current: SlpcBoardSettings = { ...DEFAULT_SLPC_BOARD_SETTINGS };
  return {
    get: () => ({ ...current }),
    set: (next) =>
      Effect.sync(() => {
        current = { ...next };
        return { ...current };
      }),
  };
}

class SlpcBoard extends Context.Service<SlpcBoard, SlpcBoardOperations & { enabled(): boolean }>()(
  "openbot/backend/SlpcBoard",
) {
  static layer(dependencies: SlpcBoardDependencies) {
    return Layer.effect(
      SlpcBoard,
      Effect.gen(function* () {
        const now = () => (dependencies.now ?? (() => new Date()))().toISOString();
        const store = new SlpcStore(dependencies.database.connection, now);
        const settings = dependencies.settings ?? memorySettings();
        return SlpcBoard.of({
          enabled: () => settings.get().enabled,
          overview: Effect.fn("SlpcBoard.overview")(function* () {
            return yield* attempt(() => ({ rooms: store.listRooms(), stateCounts: store.stateCounts() }));
          }),
          items: Effect.fn("SlpcBoard.items")(function* (input) {
            return yield* attempt(() => store.listItems(input.filter ?? {}, input.page ?? 1));
          }),
          item: Effect.fn("SlpcBoard.item")(function* (id) {
            return yield* attempt(() => store.getItem(id));
          }),
          apply: Effect.fn("SlpcBoard.apply")(function* (change, actor) {
            const result = yield* attempt((): SlpcApplyResult => applyChange(store, change, actor));
            yield* Effect.sync(() => dependencies.changed());
            return result;
          }),
          settings: () => Effect.sync(() => settings.get()),
          setSettings: Effect.fn("SlpcBoard.setSettings")(function* (input) {
            const before = settings.get().enabled;
            const next = yield* settings.set({ enabled: input.enabled });
            if (before !== next.enabled) yield* Effect.sync(() => dependencies.changed());
            return next;
          }),
        });
      }),
    );
  }
}

function applyChange(store: SlpcStore, change: SlpcChange, actor: string): SlpcApplyResult {
  switch (change.kind) {
    case "create": {
      const { kind: _kind, ...input } = change;
      const item = store.create(input, actor);
      return { itemId: item.id, item };
    }
    case "update": {
      const { kind: _kind, itemId, ...patch } = change;
      const item = store.update(itemId, patch, actor);
      return { itemId, item };
    }
    case "assign": {
      const item = store.assign(change.itemId, change.assignee, actor);
      return { itemId: change.itemId, item };
    }
    case "transition": {
      const item = store.transition(change.itemId, change.state, actor);
      return { itemId: change.itemId, item };
    }
    case "intervention": {
      store.addIntervention(
        {
          workItemId: change.itemId,
          type: change.type,
          source: change.source,
          description: change.description,
          impact: change.impact,
        },
        actor,
      );
      const item = change.itemId === null ? null : (store.getItem(change.itemId)?.item ?? null);
      return { itemId: change.itemId, item };
    }
    case "intake": {
      const result = store.addIntake(
        {
          workType: change.workType,
          summary: change.summary,
          lane: change.lane,
          createItem: change.createItem,
          parentId: change.parentId,
        },
        actor,
      );
      return { itemId: result.item?.id ?? null, item: result.item };
    }
  }
}

export const createSlpcBoard = Effect.fn("createSlpcBoard")(function* (dependencies: SlpcBoardDependencies) {
  const runtime = ManagedRuntime.make(SlpcBoard.layer(dependencies));
  const context = yield* runtime.contextEffect.pipe(
    Effect.onExit((exit) => (Exit.isFailure(exit) ? runtime.disposeEffect : Effect.void)),
  );
  const service = Context.get(context, SlpcBoard);
  return { ...service, close: () => runtime.disposeEffect } satisfies SlpcBoardHandle;
});
