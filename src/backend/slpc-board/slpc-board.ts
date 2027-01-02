import {
  DEFAULT_SLPC_BOARD_SETTINGS,
  type SlpcApplyResult,
  type SlpcApproveInput,
  type SlpcApproveResult,
  type SlpcBoardSettings,
  type SlpcChange,
  type SlpcChannelRole,
  type SlpcConcurrency,
  type SlpcItemDetail,
  type SlpcItemUsage,
  type SlpcNewGoalInput,
  slpcAutopilotActive,
} from "@brewbot/contracts/ipc";
import { Context, Effect, Exit, Layer, ManagedRuntime } from "effect";
import type { BrewBotDatabase } from "../brewbot-database";
import { attempt, boardError } from "./slpc-attempt";
import type { SlpcAgentCaller, SlpcBoardError, SlpcBoardOperations, SlpcBoardSettingsStore } from "./slpc-board-handle";
import { SlpcFactoryReader } from "./slpc-factory";
import { createSlpcFlow, type SlpcFlow, type SlpcProjectRoute, type SlpcWriter } from "./slpc-flow";
import type { SlpcGroupPort } from "./slpc-group-port";
import { type SlpcCloseGate, slpcBotRefusal } from "./slpc-permissions";
import { currentVerdict, reviewOf } from "./slpc-review";
import type { SlpcWorkItem } from "./slpc-schema";
import { SlpcStore, SlpcStoreError } from "./slpc-store";

export interface SlpcBoardDependencies {
  database: Pick<BrewBotDatabase, "connection">;
  changed: () => void;
  projects?: SlpcProjectRoute;
  now?: () => Date;
  settings?: SlpcBoardSettingsStore;
  group?: SlpcGroupPort | null;
  usage?: (agentId: string, turnId: string, since: string) => { tokens: number; costUsd: number | null } | null;
  onError?: (error: unknown) => void;
}

export type SlpcBoardHandle = SlpcBoardOperations & {
  enabled(): boolean;
  reconcile(channelId: string): Effect.Effect<void>;
  acceptCreated(itemIds: number[]): Effect.Effect<void>;
  reconcileAll(): Effect.Effect<void>;
  /** The running work items of a channel, its running limit, and its queue. Read only. */
  concurrency(channelId: string): Effect.Effect<SlpcConcurrency, SlpcBoardError>;
  close(): Effect.Effect<void>;
};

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

class SlpcBoard extends Context.Service<
  SlpcBoard,
  SlpcBoardOperations &
    Pick<SlpcBoardHandle, "enabled" | "reconcile" | "reconcileAll" | "concurrency" | "acceptCreated">
>()("openbot/backend/SlpcBoard") {
  static layer(dependencies: SlpcBoardDependencies) {
    return Layer.effect(
      SlpcBoard,
      Effect.gen(function* () {
        const now = () => (dependencies.now ?? (() => new Date()))().toISOString();
        const store = new SlpcStore(dependencies.database.connection, now);
        const settings = dependencies.settings ?? memorySettings();
        const accepts = (current: SlpcBoardSettings, channelId: string): boolean =>
          current.autoAcceptChannels?.includes(channelId) === true ||
          slpcAutopilotActive(current, channelId, Date.parse(now()));
        const flow: SlpcFlow = createSlpcFlow({
          db: dependencies.database.connection,
          store,
          port: dependencies.group ?? null,
          enabled: () => settings.get().enabled,
          autoAccept: (channelId) => accepts(settings.get(), channelId),
          runningLimit: (channelId) => settings.get().runningLimits?.[channelId] ?? null,
          changed: () => dependencies.changed(),
          onError: dependencies.onError ?? (() => {}),
          projects: dependencies.projects,
        });
        const changed = Effect.sync(() => dependencies.changed());
        const factory = new SlpcFactoryReader({
          store,
          now,
          group: dependencies.group ?? null,
          usage: dependencies.usage ?? null,
          concurrency: (channelId) => flow.concurrencySnapshot(channelId),
        });
        const edit = (change: SlpcChange, writer: SlpcWriter): Effect.Effect<SlpcApplyResult, SlpcBoardError> =>
          Effect.gen(function* () {
            const before = yield* attempt(() => beforeEdit(store, change));
            const result = yield* attempt((): SlpcApplyResult => applyChange(store, change, writer.name, null));
            if (before !== null) {
              const after = yield* attempt(() => store.getItem(before.id)?.item ?? null);
              if (after !== null) yield* flow.afterWrite(before, after, writer);
            }
            yield* flow.acceptWaiting(result.itemId, before === null);
            yield* changed;
            return result;
          });
        return SlpcBoard.of({
          enabled: () => settings.get().enabled,
          reconcile: (channelId) => flow.reconcile(channelId),
          reconcileAll: () => flow.reconcileAll(),
          acceptCreated: (itemIds) =>
            Effect.forEach(itemIds, (itemId) => flow.acceptWaiting(itemId, true), { discard: true }),
          concurrency: (channelId) => flow.concurrency(channelId),
          overview: Effect.fn("SlpcBoard.overview")(function* () {
            return yield* attempt(() => ({
              stateCounts: store.stateCounts(),
              pendingApproval: store.pendingApprovalCount(),
              supervisorAgentId: store.companyHolder("supervisor"),
              chiefAgentId: store.companyHolder("chief"),
              departments: store.departmentCounts(),
              leaders: store.leaders(),
            }));
          }),
          items: Effect.fn("SlpcBoard.items")(function* (input) {
            return yield* attempt(() => {
              const page = store.listItems(input.filter ?? {}, input.page ?? 1);
              return { ...page, items: page.items.map((item) => withInterrupted(dependencies.group, item)) };
            });
          }),
          item: Effect.fn("SlpcBoard.item")(function* (id) {
            return yield* attempt(() =>
              withReview(withUsage(dependencies, withInterruptedDetail(dependencies.group, store.getItem(id)))),
            );
          }),
          apply: Effect.fn("SlpcBoard.apply")(function* (change, actor) {
            if (change.kind === "verdict") return yield* flow.verdict(change, { name: actor, bot: false });
            if (change.kind === "intervention" && change.type === "approval" && change.itemId !== null) {
              const item = yield* attempt(() => store.getItem(change.itemId ?? 0)?.item ?? null);
              if (item === null) return yield* Effect.fail(boardError("error.slpc.missing"));
              const [outcome] = yield* flow.approveItems(
                { channelId: item.channelId, items: [{ itemId: item.id, updatedAt: item.updatedAt }] },
                actor,
              );
              if (outcome === undefined || !outcome.approved) {
                return yield* Effect.fail(outcome?.error ?? boardError("error.slpc.approval"));
              }
              return { itemId: item.id, item: outcome.item };
            }
            return yield* edit(change, { name: actor, bot: false });
          }),
          applyAsAgent: Effect.fn("SlpcBoard.applyAsAgent")(function* (change, caller) {
            if (change.kind === "verdict") {
              yield* attempt(() => botRefusal(store, change, caller));
              return yield* flow.verdict(change, { name: caller.name, agentId: caller.agentId, bot: true });
            }
            const before = yield* attempt(() => beforeEdit(store, change));
            const result = yield* attempt((): SlpcApplyResult => applyAsBot(store, change, caller));
            if (before !== null) {
              const after = yield* attempt(() => store.getItem(before.id)?.item ?? null);
              if (after !== null) yield* flow.afterWrite(before, after, { name: caller.name, bot: true });
            }
            yield* flow.acceptWaiting(result.itemId, false);
            yield* changed;
            return result;
          }),
          roles: Effect.fn("SlpcBoard.roles")(function* (channelId) {
            return yield* attempt(() => store.roles(channelId));
          }),
          setRole: Effect.fn("SlpcBoard.setRole")(function* (input) {
            const roles = yield* attempt(() => store.setRole(input.channelId, input.agentId, input.role));
            yield* changed;
            return roles;
          }),
          settings: () => Effect.sync(() => settings.get()),
          setSettings: Effect.fn("SlpcBoard.setSettings")(function* (input) {
            const before = settings.get();
            const acceptedBefore = new Set(
              [...(before.autoAcceptChannels ?? []), ...Object.keys(before.autopilotUntil ?? {})].filter((id) =>
                accepts(before, id),
              ),
            );
            const next = yield* settings.set({ ...before, ...input });
            const channels = (from: SlpcBoardSettings) => [
              ...(from.autoAcceptChannels ?? []),
              ...Object.keys(from.autopilotUntil ?? {}),
            ];
            const accepting = channels(next).filter((id) => accepts(next, id) && !acceptedBefore.has(id));
            const ended = Object.keys(before.autopilotUntil ?? {}).filter(
              (id) => next.autopilotUntil?.[id] === undefined && !accepts(next, id),
            );
            yield* attempt(() => {
              for (const channelId of ended) dependencies.projects?.returnUnstarted?.(channelId);
            });
            const widened = Object.keys(before.runningLimits ?? {}).filter(
              (id) => (next.runningLimits?.[id] ?? Number.POSITIVE_INFINITY) > (before.runningLimits?.[id] ?? 0),
            );
            if (!before.enabled && next.enabled) yield* flow.reconcileAll();
            else
              for (const channelId of new Set([...accepting, ...widened]))
                yield* flow.reconcile(channelId, accepting.includes(channelId));
            yield* changed;
            return next;
          }),
          newGoal: Effect.fn("SlpcBoard.newGoal")(function* (input: SlpcNewGoalInput, actor: string) {
            return yield* flow.newGoal(input, actor);
          }),
          newGoalAsAgent: Effect.fn("SlpcBoard.newGoalAsAgent")(function* (input, caller) {
            const role = yield* attempt(
              () => store.roles(input.channelId).find((entry) => entry.agentId === caller.agentId)?.role,
            );
            if (role !== "supervisor" && role !== "chief") return yield* Effect.fail(boardError("error.slpc.role"));
            return yield* flow.newGoal(input, caller.name, true);
          }),
          approve: Effect.fn("SlpcBoard.approve")(function* (input: SlpcApproveInput, actor: string) {
            const outcomes = yield* flow.approveItems(input, actor);
            return {
              items: outcomes.map((outcome) => ({
                itemId: outcome.itemId,
                approved: outcome.approved,
                error: outcome.error?.message ?? null,
                item: outcome.item,
              })),
            } satisfies SlpcApproveResult;
          }),
          dropItem: Effect.fn("SlpcBoard.dropItem")(function* (itemId: number, actor: string) {
            return yield* flow.dropItem(itemId, actor);
          }),
          deleteItem: Effect.fn("SlpcBoard.deleteItem")(function* (itemId: number) {
            return yield* flow.deleteItem(itemId);
          }),
          askForChanges: Effect.fn("SlpcBoard.askForChanges")(function* (input, actor, sender) {
            return yield* flow.askForChanges(input, actor, sender);
          }),
          factory: Effect.fn("SlpcBoard.factory")(function* (input) {
            return yield* attempt(() => factory.summary(input));
          }),
          factorySeries: Effect.fn("SlpcBoard.factorySeries")(function* (input) {
            return yield* attempt(() => factory.series(input));
          }),
          factoryRuns: Effect.fn("SlpcBoard.factoryRuns")(function* (input) {
            return yield* attempt(() => factory.runs(input));
          }),
        });
      }),
    );
  }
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

function beforeEdit(store: SlpcStore, change: SlpcChange): SlpcWorkItem | null {
  if (change.kind !== "update" && change.kind !== "assign" && change.kind !== "transition") return null;
  return store.getItem(change.itemId)?.item ?? null;
}

interface SlpcTarget {
  readonly group: string | null;
  readonly item: SlpcWorkItem | null;
}

function withInterrupted<T extends SlpcWorkItem>(port: SlpcGroupPort | null | undefined, item: T): T {
  const { channelId, rootTaskId, state } = item;
  if (channelId === null || rootTaskId === null || state === "Closed" || state === "Removed") return item;
  const taskId = port?.interruptedTask(channelId, rootTaskId) ?? null;
  return taskId === null ? item : { ...item, interruptedTaskId: taskId };
}

function withInterruptedDetail(port: SlpcGroupPort | null | undefined, detail: SlpcItemDetail | null) {
  return detail === null ? null : { ...detail, item: withInterrupted(port, detail.item) };
}

function withUsage(dependencies: SlpcBoardDependencies, detail: SlpcItemDetail | null): SlpcItemDetail | null {
  const { group, usage } = dependencies;
  if (detail === null || !group || !usage) return detail;
  const { channelId, createdAt, rootTaskId, qcTaskId } = detail.item;
  const taskIds = [rootTaskId, qcTaskId].filter((id): id is string => id !== null);
  if (channelId === null || taskIds.length === 0) return detail;
  let tokens = 0;
  let costUsd: number | null = 0;
  let counted = false;
  for (const turn of group.turns(channelId, taskIds)) {
    const totals = usage(turn.agentId, turn.turnId, createdAt);
    if (totals === null) {
      costUsd = null;
      continue;
    }
    counted = true;
    tokens += totals.tokens;
    costUsd = costUsd === null || totals.costUsd === null ? null : costUsd + totals.costUsd;
  }
  const value: SlpcItemUsage = { tokens, costUsd };
  return counted ? { ...detail, usage: value } : detail;
}

function withReview(detail: SlpcItemDetail | null): SlpcItemDetail | null {
  if (detail === null) return null;
  const review = reviewOf(detail);
  return review === undefined ? detail : { ...detail, review };
}

function closeGateOf(
  store: SlpcStore,
  change: SlpcChange,
  target: SlpcTarget,
  roles: readonly SlpcChannelRole[],
): SlpcCloseGate | undefined {
  const item = target.item;
  if (change.kind !== "transition" || change.state !== "Closed" || item === null) return undefined;
  const detail = store.getItem(item.id);
  return {
    qcMember: roles.some((entry) => entry.role === "qc" && entry.agentId !== item.assigneeAgentId),
    passed: detail !== null && currentVerdict(detail.activity)?.result === "pass",
  };
}

function botRefusal(store: SlpcStore, change: SlpcChange, caller: SlpcAgentCaller): void {
  const target = targetOf(store, change, caller.channelId);
  const roles = target.group === null ? [] : store.roles(target.group);
  const role = roles.find((entry) => entry.agentId === caller.agentId)?.role ?? null;
  const refusal = slpcBotRefusal({
    caller: { agentId: caller.agentId, role, groupHasRoles: roles.some((entry) => entry.role !== "chief") },
    action: change,
    item: target.item,
    closeGate: closeGateOf(store, change, target, roles),
  });
  if (refusal !== null) throw new SlpcStoreError(refusal, refusal);
  if (change.kind === "transition" && change.state === "Resolved" && store.openChildren(change.itemId).length > 0) {
    throw new SlpcStoreError("error.slpc.openChildren", "error.slpc.openChildren");
  }
}

function applyAsBot(store: SlpcStore, change: SlpcChange, caller: SlpcAgentCaller): SlpcApplyResult {
  botRefusal(store, change, caller);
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
    case "verdict":
      throw new SlpcStoreError("error.slpc.invalid", "A verdict is recorded by the board flow.");
    case "intervention": {
      if (change.type === "approval" && change.itemId !== null)
        throw new SlpcStoreError("error.slpc.approval", "error.slpc.approval");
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
          channelId: callerChannel ?? change.channelId ?? null,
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
