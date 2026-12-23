import type { SlpcViewMode } from "@brewbot/ui/features/slpc-board/slpc-board-model";

export const SLPC_BOARD_VIEW_STORAGE_KEY = "openbot:slpc-board-view";

export function readSlpcBoardView(): SlpcViewMode {
  return window.localStorage.getItem(SLPC_BOARD_VIEW_STORAGE_KEY) === "board" ? "board" : "list";
}

export function writeSlpcBoardView(view: SlpcViewMode): void {
  window.localStorage.setItem(SLPC_BOARD_VIEW_STORAGE_KEY, view);
}
