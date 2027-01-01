import type { DatabaseSync } from "node:sqlite";
import type { SlpcProjectEventTag } from "@brewbot/contracts/ipc";
import { SlpcStore } from "../slpc-board/slpc-store";

export type ProjectJournal = (itemId: number, tag: SlpcProjectEventTag, text: string) => void;

/** Writes a project event into the item's log. A failed write is reported and never fails the action before it. */
export function createProjectJournal(
  database: DatabaseSync,
  now: () => string,
  report: (error: unknown) => void,
): ProjectJournal {
  const board = new SlpcStore(database, now);
  return (itemId, tag, text) => {
    try {
      board.projectEvent(itemId, tag, text);
    } catch (error) {
      report(error);
    }
  };
}
