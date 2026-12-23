import { DEFAULT_SLPC_BOARD_SETTINGS, type SlpcBoardSettings } from "@brewbot/contracts/ipc";
import { isBoolean, isDynamicRecord } from "@brewbot/contracts/runtime-values";
import { Effect } from "effect";
import { SlpcBoardError, type SlpcBoardSettingsStore } from "../../backend/slpc-board/slpc-board-handle";
import { PreferenceStore } from "./preference-file";

export function createSlpcBoardPreferenceStore(path: string): PreferenceStore<SlpcBoardSettings> {
  return new PreferenceStore({
    path,
    defaultValue: DEFAULT_SLPC_BOARD_SETTINGS,
    damagedValue: { enabled: false },
    decode: (parsed) =>
      isDynamicRecord(parsed) && parsed.version === 1 && isBoolean(parsed.enabled) ? { enabled: parsed.enabled } : null,
  });
}

export function slpcBoardSettingsStore(store: PreferenceStore<SlpcBoardSettings>): SlpcBoardSettingsStore {
  return {
    get: () => store.get(),
    set: (settings) =>
      store
        .set({ enabled: settings.enabled })
        .pipe(
          Effect.mapError(
            () =>
              new SlpcBoardError({ code: "error.slpc.invalid", message: "The SLPC board could not save its setting." }),
          ),
        ),
  };
}
