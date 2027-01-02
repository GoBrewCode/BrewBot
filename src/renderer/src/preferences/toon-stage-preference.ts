import { createSignal } from "solid-js";

const TOON_STAGE_OPEN_STORAGE_KEY = "brewbot:toon-stage-open";

let unsavedPreference: boolean | undefined;

export function readToonStageOpen(): boolean {
  if (unsavedPreference !== undefined) return unsavedPreference;
  try {
    return window.localStorage.getItem(TOON_STAGE_OPEN_STORAGE_KEY) !== "false";
  } catch {
    return true;
  }
}

function writeToonStageOpen(open: boolean): void {
  try {
    window.localStorage.setItem(TOON_STAGE_OPEN_STORAGE_KEY, String(open));
    unsavedPreference = undefined;
  } catch {
    unsavedPreference = open;
  }
}

const [toonStageOpen, setToonStageOpenSignal] = createSignal(readToonStageOpen());

function readStorageIntoSignal(event: StorageEvent): void {
  if (event.key !== null && event.key !== TOON_STAGE_OPEN_STORAGE_KEY) return;
  setToonStageOpenSignal(readToonStageOpen());
}

if (typeof window !== "undefined") {
  window.addEventListener("storage", readStorageIntoSignal);
  import.meta.hot?.dispose(() => {
    window.removeEventListener("storage", readStorageIntoSignal);
  });
}

export function useToonStageOpen(): () => boolean {
  return toonStageOpen;
}

export function setToonStageOpen(open: boolean): void {
  writeToonStageOpen(open);
  setToonStageOpenSignal(open);
}
