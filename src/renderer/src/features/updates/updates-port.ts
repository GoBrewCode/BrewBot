import type { BrewBotDesktopApi, IdleRestartTarget, UpdateStatus } from "@brewbot/contracts/ipc";

export interface UpdatesPort {
  update: Pick<
    BrewBotDesktopApi["update"],
    | "check"
    | "download"
    | "getStatus"
    | "install"
    | "onEvent"
    | "cancelScheduledRestart"
    | "restartWhenIdle"
    | "cancelIdleRestart"
    | "restartNow"
  >;
}

export function updatesPort(): UpdatesPort {
  return window.openbot;
}

export function idleRestartTarget(status: UpdateStatus): IdleRestartTarget {
  return status.phase === "ready" && status.managedByHost !== true ? "update" : "relaunch";
}
