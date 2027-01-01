import type { SlpcViewMode } from "@brewbot/ui/features/slpc-board/slpc-board-model";

const SLPC_BOARD_VIEW_STORAGE_KEY = "openbot:slpc-board-view";

export function readSlpcBoardView(): SlpcViewMode {
  const saved = window.localStorage.getItem(SLPC_BOARD_VIEW_STORAGE_KEY);
  return saved === "board" || saved === "metrics" ? saved : "list";
}

export function writeSlpcBoardView(view: SlpcViewMode): void {
  window.localStorage.setItem(SLPC_BOARD_VIEW_STORAGE_KEY, view);
}
