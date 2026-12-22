import { createSignal } from "solid-js";

export const NO_BLUR_ATTRIBUTE = "data-brewbot-no-blur";

export const STILL_FACES_ATTRIBUTE = "data-brewbot-still-faces";

export const STILL_ICONS_ATTRIBUTE = "data-brewbot-still-icons";

export const DRAWS_ON_CPU_ATTRIBUTE = "data-brewbot-draws-on-cpu";

export function stillFacesEnabled(): boolean {
  return typeof document !== "undefined" && document.documentElement.hasAttribute(STILL_FACES_ATTRIBUTE);
}

let stillFaces: (() => boolean) | undefined;

export function documentStillFaces(): boolean {
  if (typeof document === "undefined") return false;
  if (!stillFaces) {
    const [current, setCurrent] = createSignal(stillFacesEnabled());
    new MutationObserver(() => setCurrent(stillFacesEnabled())).observe(document.documentElement, {
      attributeFilter: [STILL_FACES_ATTRIBUTE],
    });
    stillFaces = current;
  }
  return stillFaces();
}
