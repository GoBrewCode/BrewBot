import type {
  SlpcApplyResult,
  SlpcApproveInput,
  SlpcApproveResult,
  SlpcAskInput,
  SlpcBoardSettings,
  SlpcChange,
  SlpcChannelRole,
  SlpcConcurrency,
  SlpcFactoryInput,
  SlpcFactoryRunPage,
  SlpcFactoryRunsInput,
  SlpcFactorySeries,
  SlpcFactorySeriesInput,
  SlpcFactorySummary,
  SlpcItemDetail,
  SlpcItemPage,
  SlpcItemsInput,
  SlpcNewGoalInput,
  SlpcOverview,
  SlpcSetRoleInput,
} from "@brewbot/contracts/ipc";
import { type Effect, Schema } from "effect";

const SLPC_BOARD_ERROR_CODES = [
  "error.slpc.invalid",
  "error.slpc.missing",
  "error.slpc.transition",
  "error.slpc.off",
  "error.slpc.approval",
  "error.slpc.notApproved",
  "error.slpc.locked",
  "error.slpc.role",
  "error.slpc.assignee",
  "error.slpc.changed",
  "error.slpc.supervisor",
  "error.slpc.notVerified",
  "error.slpc.notResolved",
  "error.slpc.openChildren",
  "error.slpc.verdict",
  "error.slpc.needsPerson",
  "error.slpc.team",
] as const;

export interface SlpcAgentCaller {
  readonly agentId: string;
  readonly name: string;
  readonly channelId: string | null;
}

export class SlpcBoardError extends Schema.TaggedError<SlpcBoardError>()("SlpcBoardError", {
  code: Schema.Literals(SLPC_BOARD_ERROR_CODES),
  message: Schema.String,
}) {}

export interface SlpcBoardOperations {
  overview(): Effect.Effect<SlpcOverview, SlpcBoardError>;
  items(input: SlpcItemsInput): Effect.Effect<SlpcItemPage, SlpcBoardError>;
  item(id: number): Effect.Effect<SlpcItemDetail | null, SlpcBoardError>;
  apply(change: SlpcChange, actor: string): Effect.Effect<SlpcApplyResult, SlpcBoardError>;
  applyAsAgent(change: SlpcChange, caller: SlpcAgentCaller): Effect.Effect<SlpcApplyResult, SlpcBoardError>;
  roles(channelId: string): Effect.Effect<SlpcChannelRole[], SlpcBoardError>;
  concurrency(channelId: string): Effect.Effect<SlpcConcurrency, SlpcBoardError>;
  setRole(input: SlpcSetRoleInput): Effect.Effect<SlpcChannelRole[], SlpcBoardError>;
  settings(): Effect.Effect<SlpcBoardSettings, SlpcBoardError>;
  setSettings(settings: SlpcBoardSettings): Effect.Effect<SlpcBoardSettings, SlpcBoardError>;
  newGoal(input: SlpcNewGoalInput, actor: string): Effect.Effect<SlpcApplyResult, SlpcBoardError>;
  newGoalAsAgent(input: SlpcNewGoalInput, caller: SlpcAgentCaller): Effect.Effect<SlpcApplyResult, SlpcBoardError>;
  approve(input: SlpcApproveInput, actor: string): Effect.Effect<SlpcApproveResult, SlpcBoardError>;
  dropItem(itemId: number, actor: string): Effect.Effect<SlpcApplyResult, SlpcBoardError>;
  deleteItem(itemId: number): Effect.Effect<SlpcApplyResult, SlpcBoardError>;
  askForChanges(
    input: SlpcAskInput,
    actor: string,
    sender?: { id: string; name: string },
  ): Effect.Effect<SlpcApplyResult, SlpcBoardError>;
  factory(input: SlpcFactoryInput): Effect.Effect<SlpcFactorySummary, SlpcBoardError>;
  factorySeries(input: SlpcFactorySeriesInput): Effect.Effect<SlpcFactorySeries, SlpcBoardError>;
  factoryRuns(input: SlpcFactoryRunsInput): Effect.Effect<SlpcFactoryRunPage, SlpcBoardError>;
}

export interface SlpcBoardSettingsStore {
  get(): SlpcBoardSettings;
  set(settings: SlpcBoardSettings): Effect.Effect<SlpcBoardSettings, SlpcBoardError>;
}
