import {
  isSlpcApproveInput,
  isSlpcAskInput,
  isSlpcBoardSettings,
  isSlpcChange,
  isSlpcChannelInput,
  isSlpcFactoryInput,
  isSlpcFactoryRunsInput,
  isSlpcFactorySeriesInput,
  isSlpcItemInput,
  isSlpcItemsInput,
  isSlpcNewGoalInput,
  isSlpcSetRoleInput,
  type SlpcApproveInput,
  type SlpcAskInput,
  type SlpcBoardSettings,
  type SlpcChange,
  type SlpcChannelInput,
  type SlpcFactoryInput,
  type SlpcFactoryRunsInput,
  type SlpcFactorySeriesInput,
  type SlpcItemInput,
  type SlpcItemsInput,
  type SlpcNewGoalInput,
  type SlpcSetRoleInput,
} from "@brewbot/contracts/ipc";
import { sourceText } from "@brewbot/i18n/source";

export const SLPC_LOCAL_ACTOR = "you";

/** A refused request: an Error with the `error.slpc.invalid` code, never a crash of the main process. */
export function slpcInvalidError(): Error {
  return Object.assign(new Error(sourceText("error.slpc.invalid")), { code: "error.slpc.invalid" });
}

function invalid(): never {
  throw slpcInvalidError();
}

export function parseSlpcItems(value: unknown): SlpcItemsInput {
  if (!isSlpcItemsInput(value)) invalid();
  return value;
}

export function parseSlpcItem(value: unknown): SlpcItemInput {
  if (!isSlpcItemInput(value)) invalid();
  return value;
}

export function parseSlpcChange(value: unknown): SlpcChange {
  if (!isSlpcChange(value)) invalid();
  return value;
}

export function parseSlpcChannel(value: unknown): SlpcChannelInput {
  if (!isSlpcChannelInput(value)) invalid();
  return value;
}

export function parseSlpcSetRole(value: unknown): SlpcSetRoleInput {
  if (!isSlpcSetRoleInput(value)) invalid();
  return value;
}

export function parseSlpcBoardSettings(value: unknown): SlpcBoardSettings {
  if (!isSlpcBoardSettings(value)) invalid();
  return value;
}

export function parseSlpcNewGoal(value: unknown): SlpcNewGoalInput {
  if (!isSlpcNewGoalInput(value)) invalid();
  return value;
}

export function parseSlpcApprove(value: unknown): SlpcApproveInput {
  if (!isSlpcApproveInput(value)) invalid();
  return value;
}

export function parseSlpcAsk(value: unknown): SlpcAskInput {
  if (!isSlpcAskInput(value)) invalid();
  return value;
}

export function parseSlpcFactory(value: unknown): SlpcFactoryInput {
  if (!isSlpcFactoryInput(value)) invalid();
  return value;
}

export function parseSlpcFactorySeries(value: unknown): SlpcFactorySeriesInput {
  if (!isSlpcFactorySeriesInput(value)) invalid();
  return value;
}

export function parseSlpcFactoryRuns(value: unknown): SlpcFactoryRunsInput {
  if (!isSlpcFactoryRunsInput(value)) invalid();
  return value;
}
