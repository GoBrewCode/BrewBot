import type { OpenFactoryRun } from "@brewbot/contracts/ipc";
import { createRoot, flush } from "solid-js";
import { describe, expect, it } from "vitest";
import type { OpenFactoryHost } from "./openfactory-port";
import { createOpenFactoryRuns } from "./openfactory-runs";

function run(runId: number): OpenFactoryRun {
  return {
    runId,
    folder: `/sample/${runId}`,
    ranAt: "2026-12-24T10:00:00.000Z",
    report: {
      rows: [{ id: "upkeep", station: "find", title: "Upkeep", state: "ask", evidence: [] }],
      findings: [],
      met: 1,
      onWord: 1,
      meets: false,
    },
  };
}

function host(over: Partial<OpenFactoryHost> = {}): OpenFactoryHost {
  return {
    chooseFolderAndRun: async () => null,
    list: async () => [],
    ...over,
  };
}

async function settle(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
  flush();
  await new Promise((resolve) => setTimeout(resolve, 0));
  flush();
}

describe("R-OFU-01/R-OFU-03 OpenFactory runs", () => {
  it("R-OFU-03 loads the history newest first and selects the newest run", async () => {
    await createRoot(async (dispose) => {
      const runs = createOpenFactoryRuns(() => host({ list: async () => [run(2), run(1)] }));
      await settle();
      expect(runs.runs().map((entry) => entry.runId)).toEqual([2, 1]);
      expect(runs.selected()?.runId).toBe(2);
      dispose();
    });
  });

  it("R-OFU-01 a run adds its report at the front and selects it, a cancel keeps the old view", async () => {
    let saved: OpenFactoryRun | null = run(3);
    await createRoot(async (dispose) => {
      const runs = createOpenFactoryRuns(() =>
        host({
          list: async () => [run(1)],
          chooseFolderAndRun: async () => saved,
        }),
      );
      await settle();
      expect(runs.selected()?.runId).toBe(1);
      await runs.run();
      await settle();
      expect(runs.runs().map((entry) => entry.runId)).toEqual([3, 1]);
      expect(runs.selected()?.runId).toBe(3);
      expect(runs.error()).toBe(null);

      saved = null;
      await runs.run();
      await settle();
      expect(runs.runs().map((entry) => entry.runId)).toEqual([3, 1]);
      expect(runs.selected()?.runId).toBe(3);
      expect(runs.busy()).toBe(false);
      dispose();
    });
  });

  it("R-OFU-04 a failed run shows the localized message, not the raw error", async () => {
    await createRoot(async (dispose) => {
      const runs = createOpenFactoryRuns(() =>
        host({
          list: async () => [],
          chooseFolderAndRun: async () => {
            throw new Error("Command failed: npx … boom secret-value");
          },
        }),
      );
      await settle();
      expect(runs.runs()).toEqual([]);
      await runs.run();
      await settle();
      expect(runs.error()).not.toBeNull();
      expect(runs.error()).not.toContain("secret-value");
      expect(runs.busy()).toBe(false);
      dispose();
    });
  });

  it("R-OFU-03 select switches the shown run", async () => {
    await createRoot(async (dispose) => {
      const runs = createOpenFactoryRuns(() => host({ list: async () => [run(2), run(1)] }));
      await settle();
      expect(runs.selected()?.runId).toBe(2);
      runs.select(1);
      flush();
      expect(runs.selected()?.runId).toBe(1);
      dispose();
    });
  });
});
