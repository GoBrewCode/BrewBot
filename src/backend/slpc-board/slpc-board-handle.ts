import type {
  SlpcApplyResult,
  SlpcApproveInput,
  SlpcApproveResult,
  SlpcAskInput,
  SlpcBoardSettings,
  SlpcChange,
  SlpcChannelRole,
  SlpcItemDetail,
  SlpcItemPage,
  SlpcItemsInput,
  SlpcNewGoalInput,
  SlpcOverview,
  SlpcSetRoleInput,
} from "@brewbot/contracts/ipc";
import { type Effect, Schema } from "effect";

export const SLPC_BOARD_ERROR_CODES = [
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
] as const;

/** The bot that calls the board, and the group (channel) of its execution thread, or null outside a group. */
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
  setRole(input: SlpcSetRoleInput): Effect.Effect<SlpcChannelRole[], SlpcBoardError>;
  settings(): Effect.Effect<SlpcBoardSettings, SlpcBoardError>;
  setSettings(settings: SlpcBoardSettings): Effect.Effect<SlpcBoardSettings, SlpcBoardError>;
  newGoal(input: SlpcNewGoalInput, actor: string): Effect.Effect<SlpcApplyResult, SlpcBoardError>;
  approve(input: SlpcApproveInput, actor: string): Effect.Effect<SlpcApproveResult, SlpcBoardError>;
  dropItem(itemId: number, actor: string): Effect.Effect<SlpcApplyResult, SlpcBoardError>;
  askForChanges(input: SlpcAskInput, actor: string): Effect.Effect<SlpcApplyResult, SlpcBoardError>;
}

export interface SlpcBoardSettingsStore {
  get(): SlpcBoardSettings;
  set(settings: SlpcBoardSettings): Effect.Effect<SlpcBoardSettings, SlpcBoardError>;
}
