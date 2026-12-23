import type { DynamicRecord } from "@brewbot/contracts/runtime-values";
import { expect, it } from "vitest";
import { takesScreen } from "./cua-driver-action-tap";

const call = (name: string, args: DynamicRecord) => JSON.stringify({ method: "call", name, args });

it("finds the calls that take the user's screen, pointer or keyboard", () => {
  expect(takesScreen(call("bring_to_front", { pid: 1 }))).toBe(true);
  expect(takesScreen(call("type_text", { pid: 1, text: "a", delivery_mode: "foreground" }))).toBe(true);
  expect(takesScreen(call("click", { scope: "desktop", x: 1, y: 2 }))).toBe(true);
  expect(takesScreen(call("click", { x: 1, y: 2 }))).toBe(true);
  expect(takesScreen(call("run_steps", { pid: 1, steps: [{ tool: "bring_to_front", args: {} }] }))).toBe(true);
  expect(
    takesScreen(call("run_steps", { pid: 1, steps: [{ click: { x: 1, y: 2, delivery_mode: "foreground" } }] })),
  ).toBe(true);
});

it("lets background work through", () => {
  expect(takesScreen(call("click", { pid: 1, window_id: 2, x: 1, y: 2 }))).toBe(false);
  expect(takesScreen(call("click", { element_token: "e1" }))).toBe(false);
  expect(takesScreen(call("type_text", { pid: 1, text: "bring_to_front", delivery_mode: "background" }))).toBe(false);
  expect(takesScreen(call("get_desktop_state", {}))).toBe(false);
  expect(takesScreen(call("run_steps", { pid: 1, window_id: 2, steps: [{ click: { x: 1, y: 2 } }] }))).toBe(false);
});
