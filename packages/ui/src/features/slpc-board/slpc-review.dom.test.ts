import type { SlpcChange, SlpcItemDetail, SlpcReview, SlpcWorkItem } from "@brewbot/contracts/ipc";
import { cleanup, fireEvent, render, screen } from "@solidjs/testing-library";
import { createSignal } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SlpcSheet, type SlpcSheetProps } from "./SlpcSheet";
import type { SlpcBoardAgent, SlpcParentChoice } from "./slpc-board-model";

function makeItem(patch: Partial<SlpcWorkItem> & Pick<SlpcWorkItem, "id" | "type" | "title">): SlpcWorkItem {
  return {
    description: "",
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
    ...patch,
  };
}

const TASK = makeItem({ id: 7, type: "Task", title: "Task demo", description: "Task description demo" });
const AGENT: SlpcBoardAgent = {
  id: "agent-1",
  name: "Agent demo",
  avatarSeed: "seed-1",
  avatarHue: null,
  avatarColor: null,
  avatarUrl: null,
};
const PARENT: SlpcParentChoice = { id: 1, title: "Epic demo", type: "Epic", channelId: null };

const REVIEW: SlpcReview = {
  stage: "qc",
  round: 1,
  maxRounds: 3,
  formalReturns: 0,
  verdict: null,
  requirements: [{ id: "R-1", text: "The form submits", covered: true }],
};

function detail(item: SlpcWorkItem, review: SlpcReview | undefined): SlpcItemDetail {
  return {
    item,
    activity: [],
    interventions: [],
    children: [],
    allowedNextStates: [],
    ...(review === undefined ? {} : { review }),
  };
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

function progressStep(label: string): string | null {
  return screen.getByText(label).closest("li")?.getAttribute("aria-current") ?? null;
}

afterEach(() => cleanup());

describe("R-UI-01 review progress row", () => {
  it("R-UI-01 marks the step of the current stage with aria-current", () => {
    render(() => SlpcSheet(props({ detail: detail(TASK, REVIEW) })));

    expect(progressStep("QC")).toBe("step");
    expect(progressStep("Approve")).toBeNull();
    expect(progressStep("Work")).toBeNull();
    expect(progressStep("Lead check")).toBeNull();
    expect(progressStep("Closed")).toBeNull();
  });

  it("R-UI-01 a blocked stage marks the Work step and shows a Blocked badge", () => {
    render(() => SlpcSheet(props({ detail: detail(TASK, { ...REVIEW, stage: "blocked" }) })));

    expect(progressStep("Work")).toBe("step");
    expect(progressStep("QC")).toBeNull();
    expect(screen.getByText("Blocked")).toBeTruthy();
  });

  it("R-UI-01 shows no progress row when the item has no review", () => {
    render(() => SlpcSheet(props({ detail: detail(TASK, undefined) })));

    expect(screen.queryByRole("navigation", { name: "Progress" })).toBeNull();
    expect(screen.queryByText("Lead check")).toBeNull();
  });
});

describe("R-UI-02 round text", () => {
  it("R-UI-02 shows Round 2 of 3 when the round is above 1", () => {
    render(() => SlpcSheet(props({ detail: detail(TASK, { ...REVIEW, round: 2 }) })));
    expect(screen.getByText("Round 2 of 3")).toBeTruthy();
  });

  it("R-UI-02 shows no round text in the first round", () => {
    render(() => SlpcSheet(props({ detail: detail(TASK, REVIEW) })));
    expect(screen.queryByText(/^Round \d+ of \d+$/)).toBeNull();
  });
});

describe("R-RWK-02 formal-return badge", () => {
  it("R-RWK-02 shows a separate badge for formal returns, distinct from the content round", () => {
    render(() => SlpcSheet(props({ detail: detail(TASK, { ...REVIEW, round: 2, formalReturns: 3 }) })));
    expect(screen.getByText("Round 2 of 3")).toBeTruthy();
    expect(screen.getByText("Sent back for form only: 3× (no round used)")).toBeTruthy();
  });

  it("R-RWK-02 shows no badge when no result came back for form only", () => {
    render(() => SlpcSheet(props({ detail: detail(TASK, REVIEW) })));
    expect(screen.queryByText(/form only/)).toBeNull();
  });
});

describe("R-UI-03 requirement list", () => {
  it("R-UI-03 lists each requirement with its ID, its text and a readable state", () => {
    const review: SlpcReview = {
      ...REVIEW,
      requirements: [
        { id: "R-1", text: "The form submits", covered: true },
        { id: "R-2", text: "The error shows", covered: false },
      ],
    };
    render(() => SlpcSheet(props({ detail: detail(TASK, review) })));

    expect(screen.getByText("R-1")).toBeTruthy();
    expect(screen.getByText("The form submits")).toBeTruthy();
    expect(screen.getByText("R-2")).toBeTruthy();
    expect(screen.getByText("The error shows")).toBeTruthy();
    expect(screen.getByText("Reported")).toBeTruthy();
    expect(screen.getByText("Not reported yet")).toBeTruthy();
  });

  it("R-UI-03 hides the requirement list when it is empty", () => {
    render(() => SlpcSheet(props({ detail: detail(TASK, { ...REVIEW, requirements: [] }) })));
    expect(screen.queryByRole("heading", { name: "Requirements" })).toBeNull();
  });
});

describe("R-UI-04 round verdict badge", () => {
  it("R-UI-04 shows QC passed for a pass verdict", () => {
    render(() => SlpcSheet(props({ detail: detail(TASK, { ...REVIEW, verdict: "pass" }) })));
    expect(screen.getByText("QC passed")).toBeTruthy();
  });

  it("R-UI-04 shows QC failed for a fail verdict", () => {
    render(() => SlpcSheet(props({ detail: detail(TASK, { ...REVIEW, verdict: "fail" }) })));
    expect(screen.getByText("QC failed")).toBeTruthy();
  });

  it("R-UI-04 shows no verdict badge while the round has no verdict", () => {
    render(() => SlpcSheet(props({ detail: detail(TASK, REVIEW) })));
    expect(screen.queryByText("QC passed")).toBeNull();
    expect(screen.queryByText("QC failed")).toBeNull();
  });
});

const RESOLVED = makeItem({ id: 7, type: "Task", title: "Task demo", state: "Resolved" });

describe("R-UI-05 person verdict on a Resolved channel item", () => {
  it("R-UI-05 Pass sends a pass verdict with the fixed evidence text", () => {
    const onApply = vi.fn();
    render(() => SlpcSheet(props({ detail: detail(RESOLVED, REVIEW), onApply })));

    fireEvent.click(screen.getByRole("button", { name: "Pass" }));

    expect(onApply).toHaveBeenCalledWith({
      kind: "verdict",
      itemId: 7,
      result: "pass",
      evidence: "Checked by a person",
    } satisfies SlpcChange);
  });

  it("R-UI-05 Send back asks for a reason and sends a fail verdict with that reason", async () => {
    const onApply = vi.fn();
    render(() => SlpcSheet(props({ detail: detail(RESOLVED, REVIEW), onApply })));

    fireEvent.click(screen.getByRole("button", { name: "Send back" }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    const submit = screen.getByRole("button", { name: "Send back" });
    expect(submit).toHaveProperty("disabled", true);

    fireEvent.input(screen.getByRole("textbox", { name: /Reason/ }), { target: { value: "The form is missing" } });
    await new Promise((resolve) => setTimeout(resolve, 0));
    fireEvent.click(screen.getByRole("button", { name: "Send back" }));

    expect(onApply).toHaveBeenCalledWith({
      kind: "verdict",
      itemId: 7,
      result: "fail",
      evidence: "The form is missing",
    } satisfies SlpcChange);
  });

  it("R-UI-05 the verdict buttons are hidden for goals, for other states and without a channel", () => {
    const cases: SlpcWorkItem[] = [
      { ...RESOLVED, goal: true },
      { ...RESOLVED, state: "Active" },
      { ...RESOLVED, channelId: null },
    ];
    for (const item of cases) {
      render(() => SlpcSheet(props({ detail: detail(item, REVIEW) })));
      expect(screen.queryByRole("button", { name: "Pass" })).toBeNull();
      expect(screen.queryByRole("button", { name: "Send back" })).toBeNull();
      cleanup();
    }
  });

  it("R-UI-05 the verdict buttons are hidden when the item has no review", () => {
    render(() => SlpcSheet(props({ detail: detail(RESOLVED, undefined) })));
    expect(screen.queryByRole("button", { name: "Pass" })).toBeNull();
  });
});

function currentDetail(initial: SlpcItemDetail) {
  const [current, setCurrent] = createSignal<SlpcItemDetail | null>(initial);
  render(() =>
    SlpcSheet({
      ...props({ onApply: vi.fn() }),
      get detail() {
        return current();
      },
    }),
  );
  return setCurrent;
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("R-UI-05 send-back form keeps the reason until the round changes", () => {
  it("R-UI-05 a Send back that changed nothing keeps the form and the typed reason", async () => {
    const onApply = vi.fn();
    render(() => SlpcSheet(props({ detail: detail(RESOLVED, REVIEW), onApply })));

    fireEvent.click(screen.getByRole("button", { name: "Send back" }));
    await tick();
    fireEvent.input(screen.getByRole("textbox", { name: /Reason/ }), { target: { value: "The form is missing" } });
    await tick();
    fireEvent.click(screen.getByRole("button", { name: "Send back" }));
    await tick();

    expect(onApply).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("textbox", { name: /Reason/ })).toHaveProperty("value", "The form is missing");
  });

  it("R-UI-05 a reload of the same item keeps the typed reason", async () => {
    const setCurrent = currentDetail(detail(RESOLVED, REVIEW));
    fireEvent.click(screen.getByRole("button", { name: "Send back" }));
    await tick();
    fireEvent.input(screen.getByRole("textbox", { name: /Reason/ }), { target: { value: "Still typing" } });
    await tick();

    setCurrent(detail({ ...RESOLVED }, REVIEW));
    await tick();

    expect(screen.getByRole("textbox", { name: /Reason/ })).toHaveProperty("value", "Still typing");
  });

  it("R-UI-05 the form is closed and empty after the item is Resolved again in a later round", async () => {
    const setCurrent = currentDetail(detail(RESOLVED, REVIEW));
    fireEvent.click(screen.getByRole("button", { name: "Send back" }));
    await tick();
    fireEvent.input(screen.getByRole("textbox", { name: /Reason/ }), { target: { value: "Old reason" } });
    await tick();

    setCurrent(
      detail({ ...RESOLVED, state: "Active", updatedAt: "2026-12-10T00:00:00.000Z" }, { ...REVIEW, round: 2 }),
    );
    await tick();
    setCurrent(
      detail({ ...RESOLVED, state: "Resolved", updatedAt: "2026-12-11T00:00:00.000Z" }, { ...REVIEW, round: 2 }),
    );
    await tick();

    expect(screen.queryByRole("textbox", { name: /Reason/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Send back" }));
    await tick();
    expect(screen.getByRole("textbox", { name: /Reason/ })).toHaveProperty("value", "");
  });

  it("R-UI-05 opening another item starts with a closed, empty form", async () => {
    const setCurrent = currentDetail(detail(RESOLVED, REVIEW));
    fireEvent.click(screen.getByRole("button", { name: "Send back" }));
    await tick();
    fireEvent.input(screen.getByRole("textbox", { name: /Reason/ }), { target: { value: "Other item text" } });
    await tick();

    setCurrent(detail({ ...RESOLVED, id: 9, title: "Other item" }, REVIEW));
    await tick();

    expect(screen.queryByRole("textbox", { name: /Reason/ })).toBeNull();
    expect(screen.getByRole("button", { name: "Send back" })).toBeTruthy();
  });
});

describe("R-UI-07 reading order of the detail", () => {
  it("R-UI-07 shows progress, requirements, verdict, then the channel and the edit form", () => {
    render(() => SlpcSheet(props({ detail: detail(RESOLVED, { ...REVIEW, verdict: "pass" }) })));

    const progress = screen.getByRole("navigation", { name: "Progress" });
    const requirements = screen.getByRole("heading", { name: "Requirements" });
    const verdict = screen.getByRole("heading", { name: "Verdict" });
    const channel = screen.getByRole("heading", { name: "Channel" });
    const form = screen.getByRole("textbox", { name: /Title/ });
    const follows = (earlier: Node, later: Node) =>
      (earlier.compareDocumentPosition(later) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;

    expect(follows(progress, requirements)).toBe(true);
    expect(follows(requirements, verdict)).toBe(true);
    expect(follows(verdict, channel)).toBe(true);
    expect(follows(channel, form)).toBe(true);
  });
});
