import { readFile, rename, rm, writeFile } from "node:fs/promises";
import { isDynamicRecord, isString } from "@brewbot/contracts/runtime-values";
import { isMissingFileError } from "../../backend/file-errors";
import type { SlpcTeamRecord, SlpcTeamRecordStore } from "./slpc-team-service";

export function createSlpcTeamRecordFile(path: string): SlpcTeamRecordStore {
  return {
    async load() {
      try {
        const parsed = JSON.parse(await readFile(path, "utf8"));
        return isSlpcTeamRecord(parsed) ? parsed : null;
      } catch (error) {
        if (isMissingFileError(error) || error instanceof SyntaxError) return null;
        throw error;
      }
    },
    async save(record) {
      if (record === null) {
        await rm(path, { force: true });
        return;
      }
      const temp = `${path}.tmp`;
      await writeFile(temp, `${JSON.stringify(record, null, 2)}\n`, "utf8");
      await rename(temp, path);
    },
  };
}

function isSlpcTeamRecord(value: unknown): value is SlpcTeamRecord {
  return (
    isDynamicRecord(value) &&
    value.version === 1 &&
    isString(value.teamId) &&
    isString(value.name) &&
    Array.isArray(value.done)
  );
}
