import type {
  SlpcApplyResult,
  SlpcBoardSettings,
  SlpcChange,
  SlpcItemDetail,
  SlpcItemPage,
  SlpcItemsInput,
  SlpcOverview,
} from "@brewbot/contracts/ipc";
import { type Effect, Schema } from "effect";

export const SLPC_BOARD_ERROR_CODES = [
  "error.slpc.invalid",
  "error.slpc.missing",
  "error.slpc.transition",
  "error.slpc.off",
] as const;

export class SlpcBoardError extends Schema.TaggedError<SlpcBoardError>()("SlpcBoardError", {
  code: Schema.Literals(SLPC_BOARD_ERROR_CODES),
  message: Schema.String,
}) {}

export interface SlpcBoardOperations {
  overview(): Effect.Effect<SlpcOverview, SlpcBoardError>;
  items(input: SlpcItemsInput): Effect.Effect<SlpcItemPage, SlpcBoardError>;
  item(id: number): Effect.Effect<SlpcItemDetail | null, SlpcBoardError>;
  apply(change: SlpcChange, actor: string): Effect.Effect<SlpcApplyResult, SlpcBoardError>;
  settings(): Effect.Effect<SlpcBoardSettings, SlpcBoardError>;
  setSettings(settings: SlpcBoardSettings): Effect.Effect<SlpcBoardSettings, SlpcBoardError>;
}

export interface SlpcBoardSettingsStore {
  get(): SlpcBoardSettings;
  set(settings: SlpcBoardSettings): Effect.Effect<SlpcBoardSettings, SlpcBoardError>;
}
