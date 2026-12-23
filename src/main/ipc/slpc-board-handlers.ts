import { Effect } from "effect";
import type { SlpcBoardOperations } from "../../backend/slpc-board/slpc-board-handle";
import type { IpcGroupHandlers } from "./define-ipc-group";
import { scopedHandler, scopedQueryHandler } from "./scoped-handler";
import {
  parseSlpcApprove,
  parseSlpcAsk,
  parseSlpcBoardSettings,
  parseSlpcChange,
  parseSlpcChannel,
  parseSlpcItem,
  parseSlpcItems,
  parseSlpcNewGoal,
  parseSlpcSetRole,
  slpcInvalidError,
} from "./slpc-board-inputs";

// SLPC board is local only in this step: a remote server has no route for it (R-SB-08).
interface SlpcBoardIpcDependencies {
  slpcBoard: SlpcBoardOperations;
}

const LOCAL_ACTOR = "you";

function noRemote(): never {
  throw slpcInvalidError();
}

export function slpcBoardIpcHandlers({ slpcBoard }: SlpcBoardIpcDependencies): Pick<IpcGroupHandlers, "slpcBoard"> {
  return {
    slpcBoard: {
      overview: scopedQueryHandler({
        local: () => Effect.runPromise(slpcBoard.overview()),
        remote: noRemote,
      }),
      items: scopedHandler(parseSlpcItems, {
        local: (input) => Effect.runPromise(slpcBoard.items(input)),
        remote: noRemote,
      }),
      item: scopedHandler(parseSlpcItem, {
        local: (input) => Effect.runPromise(slpcBoard.item(input.itemId)),
        remote: noRemote,
      }),
      apply: scopedHandler(parseSlpcChange, {
        local: (change) => Effect.runPromise(slpcBoard.apply(change, LOCAL_ACTOR)),
        remote: noRemote,
      }),
      enabled: scopedQueryHandler({
        local: () => Effect.runPromise(slpcBoard.settings()),
        remote: noRemote,
      }),
      setEnabled: scopedHandler(parseSlpcBoardSettings, {
        local: (input) => Effect.runPromise(slpcBoard.setSettings(input)),
        remote: noRemote,
      }),
      roles: scopedHandler(parseSlpcChannel, {
        local: (input) => Effect.runPromise(slpcBoard.roles(input.channelId)),
        remote: noRemote,
      }),
      setRole: scopedHandler(parseSlpcSetRole, {
        local: (input) => Effect.runPromise(slpcBoard.setRole(input)),
        remote: noRemote,
      }),
      newGoal: scopedHandler(parseSlpcNewGoal, {
        local: (input) => Effect.runPromise(slpcBoard.newGoal(input, LOCAL_ACTOR)),
        remote: noRemote,
      }),
      approve: scopedHandler(parseSlpcApprove, {
        local: (input) => Effect.runPromise(slpcBoard.approve(input, LOCAL_ACTOR)),
        remote: noRemote,
      }),
      dropItem: scopedHandler(parseSlpcItem, {
        local: (input) => Effect.runPromise(slpcBoard.dropItem(input.itemId, LOCAL_ACTOR)),
        remote: noRemote,
      }),
      deleteItem: scopedHandler(parseSlpcItem, {
        local: (input) => Effect.runPromise(slpcBoard.deleteItem(input.itemId)),
        remote: noRemote,
      }),
      askForChanges: scopedHandler(parseSlpcAsk, {
        local: (input) => Effect.runPromise(slpcBoard.askForChanges(input, LOCAL_ACTOR)),
        remote: noRemote,
      }),
    },
  };
}
