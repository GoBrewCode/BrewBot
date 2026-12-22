import type { SlpcRole, SlpcTeamPending, SlpcTeamSeat, SlpcTeamStep } from "@brewbot/contracts/ipc";
import { describe, expect, it } from "vitest";
import { createProgressRefresh, loadSlpcTeam, openCreatedGroup } from "./slpc-team-flow";

const SEAT: SlpcTeamSeat = { provider: "claude", model: "claude-haiku-5-5" };
const SEATS: Record<SlpcRole, SlpcTeamSeat> = { supervisor: SEAT, lead: SEAT, peer: SEAT, qc: SEAT };
const DEFAULT_SEAT = { provider: "claude" as const, model: "claude-haiku-5-5" };

function pendingAt(teamId: string, done: SlpcTeamStep[]): SlpcTeamPending {
  return { teamId, name: "Demo team", goal: null, seats: SEATS, done };
}

function deferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((next) => {
    resolve = next;
  });
  return { promise, resolve };
}

describe("R-SW-08 SLPC team progress", () => {
  it("R-SW-08 shows the done steps of the team being created", async () => {
    const applied: (readonly SlpcTeamStep[])[] = [];
    const refresh = createProgressRefresh(
      async () => pendingAt("team-1", ["bots", "group"]),
      (done) => applied.push(done),
    );
    await refresh("team-1");
    expect(applied).toEqual([["bots", "group"]]);
  });

  it("R-SW-08 ignores the record of another team", async () => {
    const applied: (readonly SlpcTeamStep[])[] = [];
    const refresh = createProgressRefresh(
      async () => pendingAt("team-other", ["bots"]),
      (done) => applied.push(done),
    );
    await refresh("team-1");
    expect(applied).toEqual([]);
  });

  it("R-SW-08 ignores an answer that arrives after a newer request", async () => {
    const answers = [deferred<SlpcTeamPending | null>(), deferred<SlpcTeamPending | null>()];
    let call = 0;
    const applied: (readonly SlpcTeamStep[])[] = [];
    const refresh = createProgressRefresh(
      () => answers[call++]?.promise ?? Promise.resolve(null),
      (done) => applied.push(done),
    );
    const older = refresh("team-1");
    const newer = refresh("team-1");
    answers[1]?.resolve(pendingAt("team-1", ["bots", "group", "roles"]));
    await newer;
    answers[0]?.resolve(pendingAt("team-1", ["bots"]));
    await older;
    expect(applied).toEqual([["bots", "group", "roles"]]);
  });
});

describe("R-SW-08 SLPC team open and finish", () => {
  it("R-SW-08 shows the load error instead of dropping it when the defaults cannot load", async () => {
    const host = {
      defaults: async () => {
        throw new Error("the record file is unreadable");
      },
      pending: async () => null,
    };
    const loaded = await loadSlpcTeam(
      host,
      (error) => `Could not load: ${error instanceof Error ? error.message : ""}`,
    );
    expect(loaded).toEqual({
      defaults: null,
      pending: null,
      loadError: "Could not load: the record file is unreadable",
    });
  });

  it("R-SW-08 loads the defaults and the unfinished team together when both answer", async () => {
    const pending = pendingAt("team-old", ["bots"]);
    const defaults = {
      provider: "claude" as const,
      seats: { supervisor: DEFAULT_SEAT, lead: DEFAULT_SEAT, peer: DEFAULT_SEAT, qc: DEFAULT_SEAT },
    };
    const loaded = await loadSlpcTeam({ defaults: async () => defaults, pending: async () => pending }, () => "x");
    expect(loaded).toEqual({ defaults, pending, loadError: null });
  });

  it("R-SW-08 opens the created group in the Agents page", () => {
    const calls: string[] = [];
    openCreatedGroup("team-1", {
      showAgents: () => calls.push("showAgents"),
      open: (channelId) => calls.push(`open:${channelId}`),
    });
    expect(calls).toEqual(["showAgents", "open:team-1"]);
  });
});
