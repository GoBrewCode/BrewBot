import type { SlpcActivity, SlpcChange, SlpcItemDetail, SlpcWorkItem } from "@brewbot/contracts/ipc";
import { cleanup, fireEvent, render, screen } from "@solidjs/testing-library";
import { createSignal } from "solid-js";
import { describe, expect, it, vi } from "vitest";
import { SlpcSheet, type SlpcSheetProps } from "./SlpcSheet";
import type { SlpcBoardAgent, SlpcParentChoice } from "./slpc-board-model";

function makeItem(patch: Partial<SlpcWorkItem> & Pick<SlpcWorkItem, "id" | "type" | "title">): SlpcWorkItem {
  return {
    description: "",
    acceptanceCriteria: "",
    state: "New",
    priority: "P2",
    severity: null,
    parentId: null,
    assigneeAgentId: null,
    assigneeLabel: null,
    worktreePath: null,
    worktreeBranch: null,
    specPath: null,
    channelId: null,
    rootTaskId: null,
    approvedAt: null,
    approvedBy: null,
    goal: false,
    taskOutcome: null,
    qcTaskId: null,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    ...patch,
  };
}

function makeActivity(patch: Partial<SlpcActivity> & Pick<SlpcActivity, "id" | "event">): SlpcActivity {
  return {
    workItemId: 7,
    actor: "agent-1",
    oldState: null,
    newState: null,
    detail: "",
    createdAt: "2026-12-02T00:00:00.000Z",
    ...patch,
  };
}

const EPIC = makeItem({ id: 1, type: "Epic", title: "Epic demo" });
const PARENT: SlpcParentChoice = { id: EPIC.id, title: EPIC.title, type: EPIC.type, channelId: null };
const AGENT: SlpcBoardAgent = {
  id: "agent-1",
  name: "Agent demo",
  avatarSeed: "seed-1",
  avatarHue: null,
  avatarColor: null,
  avatarUrl: null,
};

function detail(item: SlpcWorkItem, patch: Partial<SlpcItemDetail> = {}): SlpcItemDetail {
  return { item, activity: [], interventions: [], children: [], allowedNextStates: [], ...patch };
}

function props(patch: Partial<SlpcSheetProps> = {}): SlpcSheetProps {
  return {
    detail: null,
    agents: [AGENT],
    parents: [PARENT],
    busy: false,
    onClose: vi.fn(),
    onApply: vi.fn(),
    ...patch,
  };
}

const TASK = makeItem({
  id: 7,
  type: "Task",
  title: "Task demo",
  description: "Task description demo",
  state: "Active",
  parentId: 1,
});

describe("R-SB-11 item detail sheet", () => {
  it("R-SB-11 shows the editable fields of the item and hides severity unless the type is Bug", () => {
    render(() => SlpcSheet(props({ detail: detail(TASK) })));

    expect(screen.getByRole("textbox", { name: /Title/ })).toHaveProperty("value", "Task demo");
    expect(screen.getAllByRole("textbox", { name: /Description/ })[0]).toHaveProperty("value", "Task description demo");
    expect(screen.queryByRole("combobox", { name: /Severity/ })).toBeNull();

    cleanup();
    render(() => SlpcSheet(props({ detail: detail(makeItem({ id: 8, type: "Bug", title: "Bug demo" })) })));
    expect(screen.getByRole("combobox", { name: /Severity/ })).toBeTruthy();
  });

  it("R-SB-11 shows only the allowed next states as move buttons", () => {
    render(() => SlpcSheet(props({ detail: detail(TASK, { allowedNextStates: ["Resolved", "Blocked", "Removed"] }) })));

    expect(screen.getByRole("button", { name: "Resolved" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Blocked" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Removed" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Closed" })).toBeNull();
  });

  it("R-SW-16 the parent and the owner stay shown when the lists behind them load again", async () => {
    const [parents, setParents] = createSignal([PARENT]);
    const [agents, setAgents] = createSignal([AGENT]);
    const held = makeItem({ id: 7, type: "Task", title: "Task demo", parentId: PARENT.id, assigneeAgentId: AGENT.id });
    render(() => {
      const base = props({ detail: detail(held) });
      return SlpcSheet({
        ...base,
        get parents() {
          return parents();
        },
        get agents() {
          return agents();
        },
      });
    });
    setParents([{ ...PARENT }]);
    setAgents([{ ...AGENT }]);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(screen.getByRole("combobox", { name: /Parent/ })).toHaveProperty("value", String(PARENT.id));
    expect(screen.getByRole("combobox", { name: /Owner/ })).toHaveProperty("value", AGENT.id);
  });

  it("R-SW-16 the history shows the name of a bot, not its id", () => {
    const activity = [makeActivity({ id: 1, event: "assigned", detail: `agent:${AGENT.id}` })];
    render(() => SlpcSheet(props({ detail: detail(TASK, { activity }) })));
    const history = screen.getByRole("list", { name: "History" });
    expect(history.textContent).toContain(AGENT.name);
    expect(history.textContent).not.toContain(AGENT.id);
  });

  it("R-SB-11 sends a transition change when a move button is pressed", () => {
    const onApply = vi.fn();
    render(() => SlpcSheet(props({ detail: detail(TASK, { allowedNextStates: ["Resolved"] }), onApply })));

    fireEvent.click(screen.getByRole("button", { name: "Resolved" }));

    expect(onApply).toHaveBeenCalledWith({ kind: "transition", itemId: 7, state: "Resolved" } satisfies SlpcChange);
  });

  it("R-SB-11 Save sends an update that holds only the fields that changed", () => {
    const onApply = vi.fn();
    render(() => SlpcSheet(props({ detail: detail(TASK), onApply })));

    fireEvent.input(screen.getByRole("textbox", { name: /Title/ }), { target: { value: "Task demo new" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(onApply).toHaveBeenCalledTimes(1);
    expect(onApply).toHaveBeenCalledWith({ kind: "update", itemId: 7, title: "Task demo new" });
  });

  it("R-SB-11 keeps Save disabled when nothing changed", () => {
    render(() => SlpcSheet(props({ detail: detail(TASK) })));
    expect(screen.getByRole("button", { name: "Save" })).toHaveProperty("disabled", true);
  });

  it("R-SB-11 shows activity oldest first and then the interventions", () => {
    const activity = [
      makeActivity({ id: 1, event: "updated", detail: "Title changed" }),
      makeActivity({
        id: 2,
        event: "state_changed",
        actor: "agent-2",
        oldState: "New",
        newState: "Active",
        createdAt: "2026-12-03T00:00:00.000Z",
      }),
    ];
    const intervention = {
      id: 1,
      workItemId: 7,
      type: "approval" as const,
      source: "reviewer" as const,
      description: "Looks fine demo",
      impact: "",
      createdAt: "2026-12-04T00:00:00.000Z",
    };
    render(() => SlpcSheet(props({ detail: detail(TASK, { activity, interventions: [intervention] }) })));

    const list = document.querySelector(".slpc-timeline-list");
    const events = [...(list?.querySelectorAll(".slpc-timeline-event") ?? [])];
    expect(events.map((node) => node.textContent)).toEqual(["Updated", "State changed"]);
    expect(screen.getByText("New → Active")).toBeTruthy();
    expect(screen.getByText("Looks fine demo")).toBeTruthy();
  });

  it("R-SB-11 intervention form needs a description and sends an intervention change", () => {
    const onApply = vi.fn();
    render(() => SlpcSheet(props({ detail: detail(TASK), onApply })));

    const submit = screen.getByRole("button", { name: "Add intervention" });
    expect(submit).toHaveProperty("disabled", true);

    const descriptions = screen.getAllByRole("textbox", { name: /Description/ });
    const last = descriptions[descriptions.length - 1];
    if (!last) throw new Error("no description field");
    fireEvent.input(last, { target: { value: "Needs a second look demo" } });
    fireEvent.click(submit);

    expect(onApply).toHaveBeenCalledWith({
      kind: "intervention",
      itemId: 7,
      type: "correction",
      source: "human",
      description: "Needs a second look demo",
    });
  });

  it("R-SB-11 picking an agent sends an assign change with the agent id", async () => {
    const onApply = vi.fn();
    render(() => SlpcSheet(props({ detail: detail(TASK), onApply })));

    fireEvent.change(screen.getByRole("combobox", { name: "Owner" }), { target: { value: "agent-1" } });
    // Solid 2 applies signal and store writes on the next flush, so let it run before the click reads them.
    await new Promise((resolve) => setTimeout(resolve, 0));
    fireEvent.click(screen.getByRole("button", { name: "Assign" }));

    expect(onApply).toHaveBeenCalledWith({ kind: "assign", itemId: 7, assignee: { agentId: "agent-1" } });
  });
});

describe("R-RB-23 interrupted task", () => {
  it("R-RB-23 an interrupted item shows the notice and a Resume button that calls onResume", () => {
    const onResume = vi.fn();
    render(() =>
      SlpcSheet(props({ detail: detail({ ...makeItem({ ...TASK }), interruptedTaskId: "task-child" }), onResume })),
    );

    expect(screen.getByText("The task was interrupted. Resume it to continue.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Resume" }));
    expect(onResume).toHaveBeenCalledWith("task-child");
  });

  it("R-RB-23 a task that is not interrupted shows no notice and no Resume button", () => {
    render(() => SlpcSheet(props({ detail: detail(TASK), onResume: vi.fn() })));

    expect(screen.queryByText("The task was interrupted. Resume it to continue.")).toBeNull();
    expect(screen.queryByRole("button", { name: "Resume" })).toBeNull();
  });
});

describe("R-RB-24 item usage", () => {
  it("R-RB-24 shows the tokens and the cost of the item in one line", () => {
    render(() => SlpcSheet(props({ detail: detail(TASK, { usage: { tokens: 128400, costUsd: 0.42 } }) })));

    expect(screen.getByText("Usage: 128.4K tokens · $0.42")).toBeTruthy();
  });

  it("R-RB-24 hides the usage line when the item has no usage", () => {
    render(() => SlpcSheet(props({ detail: detail(TASK) })));

    expect(screen.queryByText(/^Usage:/)).toBeNull();
  });
});
