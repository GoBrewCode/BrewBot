import { expect, it } from "vitest";
import { upcomingRuns } from "./dashboard-upcoming";

it("lists the next runs of active routines and workflows in time order", () => {
  const schedule = { kind: "hourly", minute: 0 } as const;
  const routine = (id: string, active: boolean) => ({
    id,
    name: id,
    owner: { kind: "agent" as const, agentId: "chief" },
    active,
    timezone: "UTC",
    schedule,
  });
  const at = (hour: number) => `2026-12-23T0${hour}:00:00.000Z`;
  const run = (id: string, routineId: string, hour: number, status: "scheduled" | "succeeded" = "scheduled") => ({
    id,
    routineId,
    at: at(hour),
    status,
  });
  const runs = upcomingRuns(
    {
      routines: [routine("on", true), routine("off", false)],
      runs: [run("late", "on", 9), run("paused", "off", 5), run("past", "on", 1), run("done", "on", 6, "succeeded")],
    },
    [{ workflowId: "w", nodeId: "n", name: "flow", timezone: "UTC", schedule, runs: [at(4)] }],
    Date.parse(at(3)),
  );
  expect(runs.map((entry) => entry.name)).toEqual(["flow", "on"]);
});
