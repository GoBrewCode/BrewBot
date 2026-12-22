// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  parseSlpcApprove,
  parseSlpcAsk,
  parseSlpcBoardSettings,
  parseSlpcChange,
  parseSlpcItem,
  parseSlpcItems,
  parseSlpcNewGoal,
} from "./slpc-board-inputs";

function refusal(parse: () => unknown): { message: string; code: unknown } | null {
  try {
    parse();
    return null;
  } catch (error) {
    if (!(error instanceof Error)) return null;
    return { message: error.message, code: "code" in error ? error.code : undefined };
  }
}

describe("R-SB-08 SLPC board IPC inputs", () => {
  it("R-SB-08 accepts valid change, filter and settings inputs", () => {
    expect(parseSlpcChange({ kind: "create", type: "Epic", title: "Epic demo" })).toEqual({
      kind: "create",
      type: "Epic",
      title: "Epic demo",
    });
    expect(parseSlpcChange({ kind: "transition", itemId: 3, state: "Active" })).toEqual({
      kind: "transition",
      itemId: 3,
      state: "Active",
    });
    expect(parseSlpcChange({ kind: "assign", itemId: 3, assignee: { label: "Person demo" } })).toBeTruthy();
    expect(parseSlpcItems({ filter: { role: "peer", text: "demo" }, page: 2 })).toEqual({
      filter: { role: "peer", text: "demo" },
      page: 2,
    });
    expect(parseSlpcItem({ itemId: 7 })).toEqual({ itemId: 7 });
    expect(parseSlpcBoardSettings({ enabled: true })).toEqual({ enabled: true });
  });

  it("R-SB-08 refuses a title of 201 characters with error.slpc.invalid, without crashing", () => {
    const refused = refusal(() => parseSlpcChange({ kind: "create", type: "Task", title: "x".repeat(201) }));
    expect(refused).toEqual({ message: expect.any(String), code: "error.slpc.invalid" });
  });

  it("R-SB-08 refuses a wrong enum value with error.slpc.invalid", () => {
    expect(refusal(() => parseSlpcChange({ kind: "transition", itemId: 3, state: "Done" }))?.code).toBe(
      "error.slpc.invalid",
    );
    expect(refusal(() => parseSlpcItems({ filter: { type: "Story" } }))?.code).toBe("error.slpc.invalid");
  });

  it("R-SB-08 refuses a change that is missing a required field with error.slpc.invalid", () => {
    expect(refusal(() => parseSlpcChange({ kind: "assign", itemId: 3 }))?.code).toBe("error.slpc.invalid");
    expect(refusal(() => parseSlpcChange({ kind: "create", type: "Epic" }))?.code).toBe("error.slpc.invalid");
    expect(refusal(() => parseSlpcItem({}))?.code).toBe("error.slpc.invalid");
    expect(refusal(() => parseSlpcBoardSettings({ enabled: "yes" }))?.code).toBe("error.slpc.invalid");
  });
});

describe("R-SW-12 R-SW-13 SLPC goal, approval and ask inputs", () => {
  it("R-SW-12 a goal needs a group and a title, and an empty title is refused", () => {
    expect(parseSlpcNewGoal({ channelId: "group-a", title: "Demo goal" })).toEqual({
      channelId: "group-a",
      title: "Demo goal",
    });
    expect(refusal(() => parseSlpcNewGoal({ channelId: "group-a", title: "   " }))?.code).toBe("error.slpc.invalid");
    expect(refusal(() => parseSlpcNewGoal({ title: "No group" }))?.code).toBe("error.slpc.invalid");
  });

  it("R-SW-13 approve takes one to 200 entries, each with an item id and the updatedAt the person saw", () => {
    const entry = { itemId: 4, updatedAt: "2026-12-23T10:00:00.000Z" };
    expect(parseSlpcApprove({ channelId: "group-a", items: [entry] }).items).toHaveLength(1);
    expect(refusal(() => parseSlpcApprove({ channelId: "group-a", items: [] }))?.code).toBe("error.slpc.invalid");
    const many = Array.from({ length: 201 }, () => entry);
    expect(refusal(() => parseSlpcApprove({ channelId: "group-a", items: many }))?.code).toBe("error.slpc.invalid");
    expect(refusal(() => parseSlpcApprove({ channelId: "group-a", items: [{ itemId: 4 }] }))?.code).toBe(
      "error.slpc.invalid",
    );
  });

  it("R-SW-13 ask for changes needs a group and a text that is not blank", () => {
    expect(parseSlpcAsk({ channelId: "group-a", text: "Split it" })).toEqual({
      channelId: "group-a",
      text: "Split it",
    });
    expect(refusal(() => parseSlpcAsk({ channelId: "group-a", text: "  " }))?.code).toBe("error.slpc.invalid");
  });
});
