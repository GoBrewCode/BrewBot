import type { SlpcBoardSettings } from "@brewbot/contracts/ipc";
import { describe, expect, it } from "vitest";
import { autopilotMayStart, createProjectAutopilot } from "./project-autopilot";

const START = Date.UTC(2027, 0, 2, 12);
const at = (minutes: number) => START + minutes * 60_000;
const iso = (minutes: number) => new Date(at(minutes)).toISOString();

function setup(until: Record<string, string>) {
  let clock = START;
  let settings: SlpcBoardSettings = { enabled: true, autopilotUntil: until };
  const resumed: number[] = [];
  const ticked: string[] = [];
  const pilot = createProjectAutopilot({
    settings: () => settings,
    save: async (next) => {
      settings = next;
    },
    scheduler: {
      stalledRuns: () => [{ runId: "run" }],
      resume: async () => {
        resumed.push((clock - START) / 60_000);
      },
      tick: async (channelId) => {
        ticked.push(channelId);
      },
    },
    report: (error) => {
      throw error;
    },
    now: () => clock,
  });
  return {
    resumed,
    ticked,
    settings: () => settings,
    async runTo(minutes: number) {
      for (; clock < at(minutes); clock += 60_000) await pilot.check();
      await pilot.check();
    },
  };
}

describe("project autopilot", () => {
  it("tries a stopped task again after 1, 10 and 30 minutes, then leaves it to a person", async () => {
    const pilot = setup({ a: iso(240) });
    await pilot.runTo(200);
    expect(pilot.resumed).toEqual([1, 11, 41]);
  });

  it("ends at the time, keeps other projects, and does nothing after it", async () => {
    const pilot = setup({ a: iso(5), b: iso(300) });
    await pilot.runTo(4);
    expect(pilot.ticked).toEqual([]);
    await pilot.runTo(5);
    expect(pilot.settings().autopilotUntil).toEqual({ b: iso(300) });
    expect(pilot.ticked).toEqual(["a"]);
  });

  it("lets nothing start between the end and the cleanup, and ignores a time more than a day away", () => {
    const settings = { enabled: true, autopilotUntil: { a: iso(5), far: iso(60 * 25) } };
    expect(autopilotMayStart(settings, "a", at(4))).toBe(true);
    expect(autopilotMayStart(settings, "a", at(5))).toBe(false);
    expect(autopilotMayStart(settings, "far", at(0))).toBe(false);
    expect(autopilotMayStart(settings, "other", at(5))).toBe(true);
  });
});
