import { DEFAULT_SLPC_BOARD_SETTINGS, isSlpcBoardSettings, type SlpcBoardSettings } from "@brewbot/contracts/ipc";
import { isDynamicRecord } from "@brewbot/contracts/runtime-values";
import { Effect } from "effect";
import { SlpcBoardError, type SlpcBoardSettingsStore } from "../../backend/slpc-board/slpc-board-handle";
import { PreferenceStore } from "./preference-file";

export function createSlpcBoardPreferenceStore(path: string): PreferenceStore<SlpcBoardSettings> {
  return new PreferenceStore({
    path,
    defaultValue: DEFAULT_SLPC_BOARD_SETTINGS,
    damagedValue: { enabled: false },
    decode: (parsed) => {
      if (!isDynamicRecord(parsed)) return null;
      const { version, ...settings } = parsed;
      return version === 1 && isSlpcBoardSettings(settings) ? settings : null;
    },
  });
}

export function slpcBoardSettingsStore(store: PreferenceStore<SlpcBoardSettings>): SlpcBoardSettingsStore {
  return {
    get: () => store.get(),
    set: (settings) =>
      store
        .set(settings)
        .pipe(
          Effect.mapError(
            () =>
              new SlpcBoardError({ code: "error.slpc.invalid", message: "The SLPC board could not save its setting." }),
          ),
        ),
  };
}
