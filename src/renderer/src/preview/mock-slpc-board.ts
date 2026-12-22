import type { BrewBotDesktopApi } from "@brewbot/contracts/ipc";
import { DEFAULT_SLPC_BOARD_SETTINGS, type SlpcState } from "@brewbot/contracts/ipc";

// Preview-only board: no items, and the switch starts off, as in the app.
export function mockSlpcBoard(emit: () => void): BrewBotDesktopApi["slpcBoard"] {
  let enabled = DEFAULT_SLPC_BOARD_SETTINGS.enabled;
  const stateCounts: Record<SlpcState, number> = {
    New: 0,
    Accepted: 0,
    Active: 0,
    Resolved: 0,
    Closed: 0,
    Blocked: 0,
    Removed: 0,
  };
  return {
    overview: async () => ({ stateCounts: structuredClone(stateCounts) }),
    items: async () => ({ items: [], total: 0, page: 1 }),
    item: async () => null,
    apply: async () => ({ itemId: null, item: null }),
    roles: async () => [],
    setRole: async () => [],
    enabled: async () => ({ enabled }),
    setEnabled: async (input) => {
      if (input.enabled !== enabled) {
        enabled = input.enabled;
        emit();
      }
      return { enabled };
    },
  };
}
