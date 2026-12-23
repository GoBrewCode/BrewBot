import type { SlpcItemDetail, SlpcWorkItem } from "@brewbot/contracts/ipc";
import { cleanup, fireEvent, render, screen } from "@solidjs/testing-library";
import { createSignal } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SlpcSheet, type SlpcSheetProps } from "./SlpcSheet";
import type { SlpcBoardAgent, SlpcParentChoice } from "./slpc-board-model";

const BASE: SlpcWorkItem = {
  id: 7,
  type: "Task",
  title: "Task demo",
  description: "Old description",
  acceptanceCriteria: "",
  state: "Active",
  priority: "P2",
  severity: null,
  parentId: null,
  assigneeAgentId: null,
  assigneeLabel: null,
  worktreePath: null,
  worktreeBranch: null,
  specPath: null,
  channelId: "channel-1",
  rootTaskId: null,
  approvedAt: "2026-12-02T00:00:00.000Z",
  approvedBy: "Demo person",
  goal: false,
  taskOutcome: null,
  qcTaskId: null,
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-01T00:00:00.000Z",
};

const AGENT: SlpcBoardAgent = {
  id: "agent-1",
  name: "Agent demo",
  avatarSeed: "seed-1",
  avatarHue: null,
  avatarColor: null,
  avatarUrl: null,
};
const PARENT: SlpcParentChoice = { id: 1, title: "Epic demo", type: "Epic", channelId: null };

function detail(item: SlpcWorkItem): SlpcItemDetail {
  return { item, activity: [], interventions: [], children: [], allowedNextStates: [] };
}

function later(patch: Partial<SlpcWorkItem>): SlpcWorkItem {
  return { ...BASE, updatedAt: "2026-12-05T00:00:00.000Z", ...patch };
}

function mount(initial: SlpcItemDetail, onApply: SlpcSheetProps["onApply"] = vi.fn(() => undefined)) {
  const [current, setCurrent] = createSignal<SlpcItemDetail | null>(initial);
  render(() =>
    SlpcSheet({
      get detail() {
        return current();
      },
      agents: [AGENT],
      parents: [PARENT],
      busy: false,
      onClose: vi.fn(),
      onApply,
    }),
  );
  return { setCurrent, onApply };
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

function descriptionBox(): HTMLTextAreaElement {
  const boxes = screen.getAllByRole("textbox", { name: /Description/ });
  const first = boxes[0];
  if (!(first instanceof HTMLTextAreaElement)) throw new Error("no description field");
  return first;
}

function titleBox(): HTMLInputElement {
  const box = screen.getByRole("textbox", { name: /Title/ });
  if (!(box instanceof HTMLInputElement)) throw new Error("no title field");
  return box;
}

afterEach(() => cleanup());

describe("R-UI-09 a board change keeps the edit form", () => {
  it("R-UI-09 a typed description survives a reload of the item", async () => {
    const { setCurrent } = mount(detail(BASE));

    fireEvent.input(descriptionBox(), { target: { value: "My new text" } });
    await tick();
    setCurrent(detail(later({})));
    await tick();

    expect(descriptionBox().value).toBe("My new text");
  });

  it("R-UI-09 an untouched title follows the new item", async () => {
    const { setCurrent } = mount(detail(BASE));

    setCurrent(detail(later({ title: "Server title" })));
    await tick();

    expect(titleBox().value).toBe("Server title");
  });

  it("R-UI-09 save after a reload sends only the touched description", async () => {
    const { setCurrent, onApply } = mount(detail(BASE));

    fireEvent.input(descriptionBox(), { target: { value: "Mine" } });
    await tick();
    setCurrent(detail(later({ title: "Server title" })));
    await tick();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(onApply).toHaveBeenCalledWith({ kind: "update", itemId: 7, description: "Mine" });
  });

  it("R-UI-09 after a successful save the form counts as untouched", async () => {
    const onApply = vi.fn(async () => ({ itemId: 7, item: BASE }));
    const { setCurrent } = mount(detail(BASE), onApply);

    fireEvent.input(titleBox(), { target: { value: "Mine title" } });
    await tick();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await tick();
    await tick();
    setCurrent(detail(later({ title: "Server title" })));
    await tick();

    expect(titleBox().value).toBe("Server title");
  });

  it("R-UI-09 a refused save keeps the touched field", async () => {
    const onApply = vi.fn(async () => null);
    const { setCurrent } = mount(detail(BASE), onApply);

    fireEvent.input(titleBox(), { target: { value: "Mine title" } });
    await tick();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await tick();
    await tick();
    setCurrent(detail(later({ title: "Server title" })));
    await tick();

    expect(titleBox().value).toBe("Mine title");
  });

  it("R-UI-09 the typed intervention text and the sheet element survive a reload", async () => {
    const { setCurrent } = mount(detail(BASE));
    const sheet = screen.getByRole("complementary");
    const boxes = screen.getAllByRole("textbox", { name: /Description/ });
    const intervention = boxes[boxes.length - 1];
    if (!(intervention instanceof HTMLTextAreaElement)) throw new Error("no intervention field");

    fireEvent.input(intervention, { target: { value: "Pending note" } });
    await tick();
    setCurrent(detail(later({ title: "Server title" })));
    await tick();

    expect(screen.getByRole("complementary")).toBe(sheet);
    const after = screen.getAllByRole("textbox", { name: /Description/ });
    expect(after[after.length - 1]).toHaveProperty("value", "Pending note");
  });

  it("R-UI-09 an untouched assignee follows every reload, and a typed one stays until it is assigned", async () => {
    const holderName = () => screen.getByRole("textbox", { name: /outside|name/i });
    const onApply = vi.fn(async () => ({ itemId: 7, item: null }));
    const { setCurrent } = mount(detail(BASE), onApply);
    for (const label of ["First", "Second"]) {
      setCurrent(detail(later({ assigneeLabel: label })));
      await tick();
      expect(holderName()).toHaveProperty("value", label);
    }
    fireEvent.input(holderName(), { target: { value: "Typed" } });
    await tick();
    setCurrent(detail(later({ assigneeLabel: "Third" })));
    await tick();
    expect(holderName()).toHaveProperty("value", "Typed");
    fireEvent.click(screen.getByRole("button", { name: "Assign" }));
    await tick();
    setCurrent(detail(later({ assigneeLabel: "Fourth" })));
    await tick();
    expect(holderName()).toHaveProperty("value", "Fourth");
  });

  it("R-UI-09 text typed while a save runs survives the reload after it", async () => {
    let finish: (value: unknown) => void = () => undefined;
    const { setCurrent } = mount(
      detail(BASE),
      vi.fn(() => new Promise((resolve) => (finish = resolve))),
    );
    fireEvent.input(descriptionBox(), { target: { value: "Saved" } });
    await tick();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    fireEvent.input(descriptionBox(), { target: { value: "Saved and more" } });
    await tick();
    finish({ itemId: 7, item: null });
    await tick();
    setCurrent(detail(later({ description: "Saved" })));
    await tick();
    expect(descriptionBox().value).toBe("Saved and more");
  });

  it("R-UI-09 another item starts with a clean form", async () => {
    const { setCurrent } = mount(detail(BASE));

    fireEvent.input(descriptionBox(), { target: { value: "Typed" } });
    await tick();
    setCurrent(detail(later({ id: 9, title: "Other item", description: "Other description" })));
    await tick();

    expect(descriptionBox().value).toBe("Other description");
    expect(titleBox().value).toBe("Other item");
  });
});
