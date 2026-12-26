import { isDynamicRecord } from "@brewbot/contracts/runtime-values";
import type { SlpcOrgPoint } from "@brewbot/ui/features/slpc-board/slpc-org-drag";

const ORG_LAYOUT_STORAGE_KEY = "brewbot:office-layout";

export function readOrgLayout(): Record<string, SlpcOrgPoint> {
  try {
    const saved = JSON.parse(window.localStorage.getItem(ORG_LAYOUT_STORAGE_KEY) ?? "{}");
    if (!isDynamicRecord(saved)) return {};
    return Object.fromEntries(
      Object.entries(saved).flatMap(([id, point]) =>
        isDynamicRecord(point) && Number.isFinite(point.x) && Number.isFinite(point.y)
          ? [[id, { x: Number(point.x), y: Number(point.y) }]]
          : [],
      ),
    );
  } catch {
    return {};
  }
}

export function writeOrgLayout(positions: Readonly<Record<string, SlpcOrgPoint>>): void {
  window.localStorage.setItem(ORG_LAYOUT_STORAGE_KEY, JSON.stringify(positions));
}
