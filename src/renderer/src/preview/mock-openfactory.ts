import type { BrewBotDesktopApi, OpenFactoryRun } from "@brewbot/contracts/ipc";

// Sample report from the pinned checker on a sample project. Preview data only.
const REPORT: OpenFactoryRun["report"] = {
  version: 1,
  root: "/sample/project",
  facts: { stacks: [], packageManager: null, agents: [], start: "empty" },
  rows: [
    {
      station: "find",
      id: "upkeep",
      title: "Upkeep runs on a schedule and finds its own work",
      state: "ask",
      evidence: [],
    },
  ],
  findings: [{ row: "fresh-copy", level: "missing", id: "no-git", message: "This folder isn't in git." }],
  met: 1,
  onWord: 2,
  meets: false,
  tool: "1.30.0",
};

export function mockOpenFactory(emit: () => void): BrewBotDesktopApi["openFactory"] {
  let nextId = 1;
  const runs: OpenFactoryRun[] = [];
  return {
    chooseFolderAndRun: async () => {
      const run: OpenFactoryRun = {
        runId: nextId++,
        folder: "/sample/project",
        ranAt: new Date().toISOString(),
        report: structuredClone(REPORT),
      };
      runs.unshift(run);
      emit();
      return run;
    },
    list: async () => runs.map((run) => structuredClone(run)),
  };
}
