import type { OpenFactoryRun } from "@brewbot/contracts/ipc";

export interface OpenFactoryHost {
  chooseFolderAndRun(): Promise<OpenFactoryRun | null>;
  list(): Promise<OpenFactoryRun[]>;
}

export function desktopOpenFactoryHost(): OpenFactoryHost {
  return {
    chooseFolderAndRun: () => window.brewbot.openFactory.chooseFolderAndRun(),
    list: () => window.brewbot.openFactory.list(),
  };
}
