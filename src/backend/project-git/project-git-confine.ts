import { canConfineProcesses, confineSpawnTarget } from "../processes/process-confinement";
import type { CommandTarget, ConfineTest } from "./project-git-core";

const NO_PROVIDER_STATE = { writable: [], protected: [] } as const;

export const confineTestTarget: ConfineTest = (target: CommandTarget, writableRoot: string) => {
  if (!canConfineProcesses()) return null;
  try {
    return confineSpawnTarget(
      { command: target.command, args: [...target.args], windowsVerbatimArguments: target.windowsVerbatimArguments },
      { writableRoots: [writableRoot] },
      NO_PROVIDER_STATE,
    );
  } catch {
    return null;
  }
};
