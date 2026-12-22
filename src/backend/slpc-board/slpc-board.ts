import {
  DEFAULT_SLPC_BOARD_SETTINGS,
  type SlpcApplyResult,
  type SlpcBoardSettings,
  type SlpcChange,
} from "@brewbot/contracts/ipc";
import { sourceText } from "@brewbot/i18n/source";
import { Context, Effect, Exit, Layer, ManagedRuntime } from "effect";
import type { BrewBotDatabase } from "../brewbot-database";
import {
  type SlpcAgentCaller,
  SlpcBoardError,
  type SlpcBoardOperations,
  type SlpcBoardSettingsStore,
} from "./slpc-board-handle";
import { slpcBotRefusal } from "./slpc-permissions";
import type { SlpcWorkItem } from "./slpc-schema";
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
            return yield* attempt(() => ({ stateCounts: store.stateCounts() }));
          }),
          items: Effect.fn("SlpcBoard.items")(function* (input) {
            return yield* attempt(() => store.listItems(input.filter ?? {}, input.page ?? 1));
          }),
          item: Effect.fn("SlpcBoard.item")(function* (id) {
            return yield* attempt(() => store.getItem(id));
          }),
          apply: Effect.fn("SlpcBoard.apply")(function* (change, actor) {
            const result = yield* attempt((): SlpcApplyResult => applyChange(store, change, actor, null));
            yield* Effect.sync(() => dependencies.changed());
            return result;
          }),
          applyAsAgent: Effect.fn("SlpcBoard.applyAsAgent")(function* (change, caller) {
            const result = yield* attempt((): SlpcApplyResult => applyAsBot(store, change, caller));
            yield* Effect.sync(() => dependencies.changed());
            return result;
          }),
          roles: Effect.fn("SlpcBoard.roles")(function* (channelId) {
            return yield* attempt(() => store.roles(channelId));
          }),
          setRole: Effect.fn("SlpcBoard.setRole")(function* (input) {
            const roles = yield* attempt(() => store.setRole(input.channelId, input.agentId, input.role));
            yield* Effect.sync(() => dependencies.changed());
            return roles;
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

interface SlpcTarget {
  readonly group: string | null;
  readonly item: SlpcWorkItem | null;
}

function targetOf(store: SlpcStore, change: SlpcChange, callerChannel: string | null): SlpcTarget {
  if (change.kind === "create" || change.kind === "intake") {
    const parent = change.parentId == null ? null : (store.getItem(change.parentId)?.item ?? null);
    return { group: parent?.channelId ?? callerChannel, item: null };
  }
  if (change.itemId === null) return { group: callerChannel, item: null };
  const item = store.getItem(change.itemId)?.item ?? null;
  return { group: item?.channelId ?? callerChannel, item };
}

function applyAsBot(store: SlpcStore, change: SlpcChange, caller: SlpcAgentCaller): SlpcApplyResult {
  const target = targetOf(store, change, caller.channelId);
  const roles = target.group === null ? [] : store.roles(target.group);
  const role = roles.find((entry) => entry.agentId === caller.agentId)?.role ?? null;
  const refusal = slpcBotRefusal({
    caller: { agentId: caller.agentId, role, groupHasRoles: roles.length > 0 },
    action: change,
    item: target.item,
  });
  if (refusal !== null) throw new SlpcStoreError(refusal, refusal);
  return applyChange(store, change, caller.name, caller.channelId);
}

function applyChange(
  store: SlpcStore,
  change: SlpcChange,
  actor: string,
  callerChannel: string | null,
): SlpcApplyResult {
  switch (change.kind) {
    case "create": {
      const { kind: _kind, ...input } = change;
      const item = store.create({ ...input, channelId: callerChannel }, actor);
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
          channelId: callerChannel,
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
