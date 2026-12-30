import { isBoundedString } from "./ipc-bounded-values";
import { type DynamicRecord, isDynamicRecord, isNumber, isString } from "./runtime-values";

// The OpenFactory audit reads a folder that the user picked and answers one JSON report. The backend
// does not interpret the report: it keeps it as it arrived and the renderer explains it.
export interface OpenFactoryRun {
  runId: number;
  folder: string;
  ranAt: string;
  report: DynamicRecord;
}

export function isOpenFactoryRun(value: unknown): value is OpenFactoryRun {
  if (!isDynamicRecord(value)) return false;
  return (
    isNumber(value.runId) &&
    isString(value.folder) &&
    isBoundedString(value.folder, 1000) &&
    isString(value.ranAt) &&
    isDynamicRecord(value.report)
  );
}

export function isOpenFactoryRunList(value: unknown): value is OpenFactoryRun[] {
  return Array.isArray(value) && value.every((run) => isOpenFactoryRun(run));
}
