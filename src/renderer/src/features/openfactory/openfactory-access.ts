import type { ServerSummary } from "@brewbot/contracts/ipc";

// The checker reads a folder on the computer it runs on. A joined server has none of the user's
// folders, so the actions show only for the local machine and hide elsewhere.
export function openFactoryAvailable(server: ServerSummary | undefined): boolean {
  return server?.kind === "local";
}
