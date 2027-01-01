import type {
  ProjectActivity,
  ProjectCell,
  ProjectCellKind,
  ProjectSummary,
  ProjectTaskColumn,
  ProjectTaskProgress,
  SlpcListItem,
  SlpcPriority,
  SlpcState,
  SlpcType,
} from "@brewbot/contracts/ipc";
import {
  FactoryProjectView,
  type FactoryProjectViewProps,
} from "@brewbot/ui/features/factory/project/FactoryProjectView";
import { OpenFactoryView } from "@brewbot/ui/features/openfactory/OpenFactoryView";
import type { OpenFactoryReport } from "@brewbot/ui/features/openfactory/openfactory-model";
import type { SlpcBoardAgent } from "@brewbot/ui/features/slpc-board/slpc-board-model";
import { TextProvider } from "@brewbot/ui/text";
import type { JSX } from "@solidjs/web";
import { createSignal } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { SLPC_MANY_ITEMS, SLPC_STORY_AGENTS } from "./slpc-board-fixtures";

const meta = {
  title: "Factory/Project view",
  parameters: { layout: "fullscreen" },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const PROJECT: ProjectSummary = {
  channelId: "shop-web",
  name: "shop-web",
  rootPath: "/projects/shop-web",
  folderMissing: false,
  mainBranch: "main",
  doneWhen: null,
  mode: "simple",
  testCommand: "bun test",
  threadLimit: 4,
  models: { light: null, medium: null, heavy: null },
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2027-01-01T08:00:00.000Z",
};

const BOTS: SlpcBoardAgent[] = [
  ...SLPC_STORY_AGENTS.slice(0, 1).map((agent) => ({
    ...agent,
    id: "builder",
    name: "Builder",
    avatarSeed: "builder",
  })),
  ...SLPC_STORY_AGENTS.slice(1, 2).map((agent) => ({ ...agent, id: "research", name: "Research" })),
  ...SLPC_STORY_AGENTS.slice(0, 1).map((agent) => ({ ...agent, id: "launch", name: "Launch", avatarSeed: "launch" })),
];
const BOT = { builder: "builder", research: "research", launch: "launch" } as const;

function task(
  id: number,
  type: SlpcType,
  title: string,
  state: SlpcState,
  priority: SlpcPriority,
  bot: keyof typeof BOT | null,
  outcome: SlpcListItem["taskOutcome"] = null,
): SlpcListItem {
  const item: SlpcListItem = {
    id,
    type,
    title,
    description: "",
    acceptanceCriteria: "",
    state,
    priority,
    severity: null,
    parentId: null,
    assigneeAgentId: bot === null ? null : BOT[bot],
    assigneeLabel: null,
    worktreePath: null,
    worktreeBranch: null,
    specPath: null,
    channelId: "shop-web",
    rootTaskId: null,
    approvedAt: "2026-12-30T00:00:00.000Z",
    approvedBy: "you",
    goal: false,
    taskOutcome: outcome,
    qcTaskId: null,
    createdAt: "2026-12-29T00:00:00.000Z",
    updatedAt: "2027-01-01T10:00:00.000Z",
    childTotal: 0,
    childDone: 0,
    allowedNextStates:
      state === "New"
        ? ["Accepted", "Active"]
        : state === "Active"
          ? ["Resolved", "Blocked"]
          : state === "Blocked"
            ? ["Active"]
            : state === "Resolved"
              ? ["Active", "Closed"]
              : state === "Closed"
                ? []
                : ["Active"],
  };
  return item;
}

const MOCK_TASKS: SlpcListItem[] = [
  { ...task(10, "Epic", "Add CSV export", "New", "P2", null), goal: true },
  task(23, "Task", "Split cart store", "New", "P3", null),
  task(25, "Feature", "Add promo banner", "New", "P2", null),
  ...Array.from({ length: 10 }, (_, index) => task(40 + index, "Task", `Backlog item ${index + 1}`, "New", "P2", null)),
  task(21, "Feature", "Add filter chips", "Active", "P2", "builder"),
  task(24, "Feature", "Rate limit checkout", "Active", "P2", "builder"),
  task(18, "Feature", "Cart totals", "Active", "P2", "research"),
  task(15, "Feature", "Webhook retries", "Blocked", "P1", "builder"),
  task(12, "Bug", "Payment retry", "Blocked", "P2", "launch", "failed"),
  task(9, "Bug", "Fix session expiry", "Closed", "P2", "launch"),
  ...Array.from({ length: 29 }, (_, index) =>
    task(100 + index, "Task", `Shipped change ${index + 1}`, "Closed", "P2", "launch"),
  ),
];

function entry(
  itemId: number,
  column: ProjectTaskColumn,
  patch: Partial<ProjectTaskProgress> = {},
): ProjectTaskProgress {
  return {
    itemId,
    column,
    step: "working",
    reason: null,
    position: null,
    round: 1,
    added: 0,
    removed: 0,
    tokens: null,
    costUsd: null,
    reviewable: false,
    ...patch,
  };
}

const PROGRESS: ProjectTaskProgress[] = [
  entry(23, "todo", { step: "notApproved" }),
  entry(21, "doing", { step: "working", round: 2, added: 48, removed: 12, tokens: 182_000, costUsd: 1.84 }),
  entry(24, "doing", { step: "queued", reason: "Waiting for a free thread", position: 2 }),
  entry(18, "doing", { step: "working", added: 12, removed: 3, tokens: 64_000, costUsd: 0.61 }),
  entry(15, "needsYou", {
    step: "ready",
    reviewable: true,
    round: 3,
    added: 161,
    removed: 44,
    tokens: 402_000,
    costUsd: 3.9,
  }),
  entry(12, "needsYou", { step: "stopped", reason: "Payment sandbox key is missing" }),
  entry(9, "done", { step: "done", round: 2, added: 94, removed: 9, tokens: 520_000, costUsd: 4.72 }),
];

const START = Date.parse("2027-01-01T10:42:00.000Z");

function mockCells(): ProjectCell[] {
  const head: Omit<ProjectCell, "id" | "at">[] = [
    {
      kind: "commit",
      agentId: "builder",
      itemId: 21,
      itemTitle: "Add filter chips",
      sha: "a1f3c2e",
      subject: "Add filter chips to the list",
      added: 48,
      removed: 12,
    },
    {
      kind: "running",
      agentId: "research",
      itemId: 18,
      itemTitle: "Cart totals",
      sha: null,
      subject: null,
      added: null,
      removed: null,
    },
    {
      kind: "commit",
      agentId: "builder",
      itemId: 15,
      itemTitle: "Webhook retries",
      sha: "9b07d4c",
      subject: "Retry webhooks with backoff",
      added: 161,
      removed: 44,
    },
    {
      kind: "error",
      agentId: "launch",
      itemId: 12,
      itemTitle: "Payment retry",
      sha: null,
      subject: null,
      added: null,
      removed: null,
    },
    {
      kind: "commit",
      agentId: "launch",
      itemId: 9,
      itemTitle: "Fix session expiry",
      sha: "4e8aa10",
      subject: "Expire sessions on the server",
      added: 94,
      removed: 9,
    },
  ];
  const fill: ProjectCellKind[] = [];
  for (let i = 0; i < 149; i += 1) fill.push("commit");
  fill.push("running", "running", "error", "open");
  const items = MOCK_TASKS.map((item) => item.id);
  const bots = ["builder", "research", "launch"] as const;
  const rest = fill.map((kind, index): Omit<ProjectCell, "id" | "at"> => {
    const itemId = items[(index * 7) % items.length] ?? 9;
    const bot = bots[index % bots.length] ?? "builder";
    const committed = kind === "commit";
    return {
      kind,
      agentId: BOT[bot],
      itemId,
      itemTitle: MOCK_TASKS.find((item) => item.id === itemId)?.title ?? "Task",
      sha: committed ? `c0ffee${(index + 10).toString(16)}` : null,
      subject: committed ? `Change ${index}` : null,
      added: committed ? 10 + (index % 30) : null,
      removed: committed ? index % 9 : null,
    };
  });
  return [...head, ...rest].map((cell, index) => ({
    ...cell,
    id: `cell-${index}`,
    at: new Date(START - index * 5 * 60_000).toISOString(),
  }));
}

const HOURLY = [0, 0, 0, 0, 0, 1, 0, 1, 0, 1, 2, 0, 1, 2, 0, 1, 1, 0, 1, 0, 0, 0, 0, 0];
const DAILY = [3, 5, 2, 7, 6, 9, 4, 8, 5, 11, 7, 6, 9, 12];

function activityFrom(cells: ProjectCell[], tasks: ProjectTaskProgress[] = PROGRESS): ProjectActivity {
  return {
    channelId: "shop-web",
    running: 3,
    threadLimit: PROJECT.threadLimit,
    tasks,
    plan: [],
    planFailures: [],
    commits24h: 12,
    doneToday: 5,
    hourly: HOURLY,
    daily: DAILY,
    cells,
  };
}

const CRITERIA_ROWS: OpenFactoryReport["rows"] = Array.from({ length: 9 }, (_, index) => ({
  id: `criterion-${index + 1}`,
  station: index < 3 ? "find" : "build",
  title: `Criterion ${index + 1}: the project meets the standard`,
  state: index === 0 ? "ask" : index < 7 ? "pass" : "fail",
  evidence:
    index < 7
      ? [{ what: "Checked against the repository.", file: "AGENTS.md", line: 12 + index }]
      : [{ what: "Stale skill paths." }],
}));

const CRITERIA_REPORT: OpenFactoryReport = {
  rows: CRITERIA_ROWS,
  findings: [],
  met: 7,
  onWord: 0,
  meets: false,
  departments: [],
  standardWithout: [],
};

const noop = () => undefined;
const log = (...detail: unknown[]) => window.dispatchEvent(new CustomEvent("factory-project", { detail }));

function FactoryStory(props: Partial<FactoryProjectViewProps> & { withReport?: boolean }): JSX.Element {
  const { withReport = true, ...rest } = props;
  return (
    <TextProvider locale="en">
      <div style={{ height: "100vh" }}>
        <FactoryProjectView
          project={PROJECT}
          activity={activityFrom(mockCells())}
          tasks={MOCK_TASKS}
          bots={BOTS}
          members={BOTS}
          status="ready"
          counts={{ plan: 3, checksMet: 7, checksTotal: 9, team: 3 }}
          criteriaReport={
            withReport ? (
              <OpenFactoryView
                embedded
                runs={[]}
                selected={{
                  runId: 1,
                  folder: "/projects/shop-web",
                  ranAt: "2027-01-01T08:00:00.000Z",
                  report: CRITERIA_REPORT,
                }}
                canRun
                onRun={noop}
                onSelectRun={noop}
                runLabel={() => "Jan 1, 08:00"}
              />
            ) : undefined
          }
          onBack={() => log("back")}
          onRetry={() => log("retry")}
          onRerunCheck={() => log("rerun-check")}
          onOpenTask={(id) => log("open-task", id)}
          onOpenReview={(id) => log("open-review", id)}
          onStopTask={(id) => {
            log("stop-task", id);
          }}
          onResumeTask={(id) => {
            log("resume-task", id);
          }}
          onApply={(change) => {
            log("apply", change);
          }}
          onDropTask={(id) => {
            log("drop-task", id);
          }}
          onDeleteTask={(id) => {
            log("delete-task", id);
          }}
          onNewGoal={() => log("new-goal")}
          onOpenSchedule={() => log("open-schedule")}
          {...rest}
        />
      </div>
    </TextProvider>
  );
}

export const WithData: Story = {
  render: () => <FactoryStory />,
};

function emptyActivity(): ProjectActivity {
  return {
    ...activityFrom([], []),
    running: 0,
    commits24h: 0,
    doneToday: 0,
    hourly: Array.from({ length: 24 }, () => 0),
    daily: Array.from({ length: 14 }, () => 0),
  };
}

export const Empty: Story = {
  render: () => <FactoryStory activity={emptyActivity()} tasks={[]} withReport={false} />,
};

export const OneTask: Story = {
  render: () => <FactoryStory activity={emptyActivity()} tasks={MOCK_TASKS.slice(0, 1)} withReport={false} />,
};

const FORTY_TASKS: SlpcListItem[] = Array.from({ length: 40 }, (_, index) => {
  const states: SlpcState[] = ["New", "Active", "Blocked", "Closed"];
  const bots: (keyof typeof BOT | null)[] = ["builder", "research", "launch", null];
  return task(
    300 + index,
    index % 3 === 0 ? "Feature" : "Task",
    `Queued work item ${index + 1}`,
    states[index % 4] ?? "New",
    "P2",
    bots[index % 4] ?? null,
  );
});
const FORTY_PROGRESS: ProjectTaskProgress[] = FORTY_TASKS.flatMap((item, index) => {
  const column = (["todo", "doing", "needsYou", "done"] as const)[index % 4] ?? "todo";
  return column === "todo"
    ? []
    : [entry(item.id, column, { step: column === "done" ? "done" : "working", added: 7, removed: 2 })];
});

export const FortyTasks: Story = {
  render: () => (
    <FactoryStory activity={activityFrom(mockCells(), FORTY_PROGRESS)} tasks={FORTY_TASKS} withReport={false} />
  ),
};

const LONG_TITLE =
  "Reconcile the nightly settlement export with the ledger after a partial webhook retry and keep the audit trail intact for every refunded order in the batch";
const LONG_TASKS: SlpcListItem[] = [
  task(401, "Feature", LONG_TITLE, "Active", "P1", "builder"),
  task(402, "Bug", LONG_TITLE, "Blocked", "P2", "launch"),
];
const LONG_PROGRESS: ProjectTaskProgress[] = [
  entry(401, "doing", {
    step: "working",
    round: 2,
    added: 212,
    removed: 37,
    tokens: 1_240_000,
    costUsd: 9.41,
    reason:
      "Waiting for the ledger schema review to finish before the next migration can start, and then for a free thread on the shared runner",
    position: 1,
  }),
  entry(402, "needsYou", { step: "blocked", reason: LONG_TITLE, round: 3 }),
];

export const LongTitles: Story = {
  render: () => (
    <FactoryStory activity={activityFrom(mockCells(), LONG_PROGRESS)} tasks={LONG_TASKS} withReport={false} />
  ),
};

export const ViewOnly: Story = {
  render: () => <FactoryStory project={null} title="Shared board" />,
};

export const WithNotice: Story = {
  render: () => <FactoryStory notice={<p>Suggestion: move #23 to Doing once it is approved.</p>} />,
};

export const Loading: Story = {
  render: () => <FactoryStory status="loading" activity={null} tasks={[]} />,
};

export const Failed: Story = {
  render: () => <FactoryStory status="error" activity={null} tasks={[]} error={new Error("Disk unavailable")} />,
};

function LiveManyItems(): JSX.Element {
  const base = mockCells();
  const seeded: ProjectCell[] = [];
  for (let index = 0; index < 600; index += 1) {
    const cell = base[index % base.length];
    if (cell) seeded.push({ ...cell, id: `many-${index}` });
  }
  const [cells, setCells] = createSignal(seeded);
  Object.assign(window, {
    __factoryAddCell: () =>
      setCells((current) => {
        const [latest] = current;
        if (!latest) return current;
        return [{ ...latest, id: `new-${current.length}`, at: new Date().toISOString() }, ...current.slice(0, 599)];
      }),
  });
  return (
    <TextProvider locale="en">
      <div style={{ height: "100vh" }}>
        <FactoryProjectView
          project={PROJECT}
          activity={activityFrom(cells())}
          tasks={SLPC_MANY_ITEMS}
          progress={new Map()}
          bots={BOTS}
          members={BOTS}
          status="ready"
          onBack={noop}
          onRetry={noop}
          onRerunCheck={noop}
          onOpenTask={noop}
          onOpenReview={noop}
          onStopTask={noop}
          onResumeTask={noop}
        />
      </div>
    </TextProvider>
  );
}

export const ManyItems: Story = {
  render: () => <LiveManyItems />,
};
