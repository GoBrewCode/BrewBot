import { expect, it } from "vitest";
import { chooseTargets } from "./computer-use-target-window";
import type { ComputerUseAgentSession } from "./cua-driver-action-tap";

const NOW = 10_000;
const OWN_PID = 999;
const windows = {
  windows: [
    {
      window_id: 1,
      pid: 10,
      app_name: "Notes",
      title: "Secret draft",
      bounds: { x: 0, y: 0, width: 400, height: 400 },
      z_index: 2,
    },
    {
      window_id: 2,
      pid: 20,
      app_name: "Mail",
      title: "Inbox",
      bounds: { x: 500, y: 0, width: 400, height: 400 },
      z_index: 1,
    },
  ],
};

const session = (
  agentId: string,
  tool: string,
  windowId: number,
  at = NOW - 100,
  pid = windowId * 10,
): ComputerUseAgentSession => ({
  agentId,
  lastCallAt: at,
  action: { tool, pid, windowId, at },
  pointer: null,
});

const activities = (sessions: ComputerUseAgentSession[]) =>
  Object.fromEntries(
    chooseTargets({ windows, sessions, ownPid: OWN_PID, previous: new Map(), now: NOW }).map((highlight) => [
      highlight.agentId,
      highlight.activity,
    ]),
  );

it("gives each agent its own activity and app", () => {
  expect(activities([session("builder", "type_text", 1), session("reviewer", "get_window_state", 2)])).toEqual({
    builder: { kind: "type", app: "Notes" },
    reviewer: { kind: "look", app: "Mail" },
  });
});

it("maps a double click to the click kind", () => {
  expect(activities([session("a", "double_click", 1)]).a).toEqual({ kind: "click", app: "Notes" });
});

it("gives no activity to a tool that is not in the map", () => {
  expect(activities([session("a", "launch_app", 1)]).a).toBeUndefined();
});

it("keeps typed text and window titles out of the activity", () => {
  const [highlight] = chooseTargets({
    windows,
    sessions: [session("a", "type_text", 1)],
    ownPid: OWN_PID,
    previous: new Map(),
    now: NOW,
  });
  expect(Object.keys(highlight?.activity ?? {}).sort()).toEqual(["app", "kind"]);
  expect(JSON.stringify(highlight?.activity)).not.toContain("Secret draft");
});

it("gives no activity when the window has no app name", () => {
  const unnamed = { windows: [{ ...windows.windows[0], app_name: "" }] };
  const [highlight] = chooseTargets({
    windows: unnamed,
    sessions: [session("a", "click", 1)],
    ownPid: OWN_PID,
    previous: new Map(),
    now: NOW,
  });
  expect(highlight?.activity).toBeUndefined();
});

it("uses the newer of the action and the pointer", () => {
  const moved: ComputerUseAgentSession = {
    ...session("a", "click", 1, NOW - 500),
    pointer: { tool: "scroll", windowId: 1, screenshotWidth: null, x: 1, y: 1, at: NOW - 50 },
  };
  expect(activities([moved]).a).toEqual({ kind: "scroll", app: "Notes" });
});

it("keeps the last action while the pointer only moves", () => {
  const moved: ComputerUseAgentSession = {
    ...session("a", "type_text", 1, NOW - 500),
    pointer: { tool: "move_cursor", windowId: null, screenshotWidth: null, x: 1, y: 1, at: NOW - 50 },
  };
  expect(activities([moved]).a).toEqual({ kind: "type", app: "Notes" });
});
