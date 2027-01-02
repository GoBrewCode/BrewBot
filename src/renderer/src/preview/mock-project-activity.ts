import type { ProjectActivity, ProjectCell, ProjectOverview, ProjectReview } from "@brewbot/contracts/ipc";

const TASKS = [
  { id: 201, title: "Add the export button", agentId: "chief" },
  { id: 202, title: "Fix the date filter", agentId: "research" },
  { id: 203, title: "Update the schema", agentId: "research" },
] as const;

export function mockProjectActivity() {
  const now = Date.now();
  const at = (minutesAgo: number) => new Date(now - minutesAgo * 60_000).toISOString();
  const hourly = Array.from({ length: 24 }, (_, hour) => (hour * 7) % 5);
  const daily = Array.from({ length: 14 }, (_, day) => (day * 3) % 6);
  const overview: ProjectOverview[] = [
    {
      channelId: "sample-project",
      agentIds: ["chief", "research"],
      agents: [
        { agentId: "chief", running: 1, needsYou: 1 },
        { agentId: "research", running: 1, needsYou: 1 },
      ],
      leadAgentId: "chief",
      running: 2,
      needsYou: 2,
      needs: [
        {
          itemId: 101,
          title: "Add the export button",
          agentId: "chief",
          step: "ready",
          reason: null,
          reviewable: true,
        },
        {
          itemId: 102,
          title: "Sync settings",
          agentId: "research",
          step: "blocked",
          reason:
            "Not started: OpenCode cannot block git push from a project task, so BrewBot does not run it here. Claude and Codex can do it.",
          reviewable: false,
        },
      ],
      planItems: [
        { itemId: 11, title: "Add the export menu item", updatedAt: "2026-12-23T09:00:00.000Z" },
        { itemId: 12, title: "Write the CSV encoder", updatedAt: "2026-12-23T09:00:00.000Z" },
        { itemId: 13, title: "Add export tests", updatedAt: "2026-12-23T09:00:00.000Z" },
        { itemId: 14, title: "Write the CSV header", updatedAt: "2026-12-23T09:00:00.000Z" },
      ],
      planTotal: 4,
      doing: "Add the export button",
      commitsToday: 42,
      doneToday: 1,
      criteria: { met: 6, total: 9 },
    },
    {
      channelId: "sample-notes",
      agentIds: [],
      agents: [],
      needs: [],
      planItems: [],
      planTotal: 0,
      leadAgentId: null,
      running: 0,
      needsYou: 0,
      doing: null,
      commitsToday: null,
      doneToday: null,
      criteria: null,
    },
  ];
  const commits: ProjectCell[] = Array.from({ length: 42 }, (_, index) => {
    const task = TASKS[index % TASKS.length] ?? TASKS[0];
    const sha = (0x4f2a9c1 + index * 0x1013).toString(16).padStart(7, "0").slice(0, 7);
    return {
      id: `commit:${sha}`,
      kind: "commit",
      agentId: task.agentId,
      itemId: task.id,
      itemTitle: task.title,
      at: at(20 + index * 17),
      sha,
      subject: `${task.title}: step ${index + 1}`,
      added: index % 4 === 3 ? 0 : 3 + ((index * 7) % 40),
      removed: index % 4 === 3 ? 0 : (index * 3) % 6,
    };
  });
  const activity: ProjectActivity = {
    channelId: "sample-project",
    running: 2,
    threadLimit: 4,
    plan: [
      { itemId: 11, difficulty: "light", files: ["src/export/menu.ts"], dependsOn: [] },
      { itemId: 12, difficulty: "medium", files: ["src/export/csv.ts"], dependsOn: [11] },
      { itemId: 13, difficulty: "light", files: ["src/export/csv.test.ts"], dependsOn: [12] },
    ],
    planFailures: [{ goalId: 20, reason: "The goal names no file or test, so the lead could not split it." }],
    tasks: [
      {
        itemId: 201,
        column: "needsYou",
        step: "working",
        reason: "Approval needed",
        position: null,
        round: 2,
        added: 48,
        removed: 6,
        tokens: null,
        reviewable: false,
        costUsd: null,
      },
      {
        itemId: 202,
        column: "needsYou",
        step: "inReview",
        reason: "Approval needed",
        position: null,
        round: 3,
        added: 12,
        removed: 3,
        tokens: null,
        reviewable: true,
        costUsd: null,
      },
      {
        itemId: 203,
        column: "doing",
        step: "working",
        reason: null,
        position: null,
        round: 1,
        added: 20,
        removed: 4,
        tokens: null,
        reviewable: false,
        costUsd: null,
      },
    ],
    commits24h: hourly.reduce((sum, count) => sum + count, 0),
    doneToday: 1,
    hourly,
    daily,
    cells: [
      ...commits,
      {
        id: "commit:none",
        kind: "commit",
        agentId: "chief",
        itemId: 201,
        itemTitle: "Add the export button",
        at: at(3),
        sha: null,
        subject: null,
        added: null,
        removed: null,
      },
      {
        id: "run:sample-2",
        kind: "running",
        agentId: "research",
        itemId: 202,
        itemTitle: "Fix the date filter",
        at: at(5),
        sha: null,
        subject: null,
        added: null,
        removed: null,
      },
      {
        id: "run:sample-3",
        kind: "error",
        agentId: "research",
        itemId: 203,
        itemTitle: "Update the schema",
        at: at(90),
        sha: null,
        subject: null,
        added: null,
        removed: null,
      },
    ],
  };
  const review: ProjectReview = {
    channelId: "sample-project",
    itemId: 202,
    title: "Fix the date filter",
    agentId: "research",
    branch: "task/202-fix-date-filter",
    mainBranch: "main",
    headSha: "4f2a9c1e0b7d",
    hasRemote: true,
    conflictFiles: null,
    tests: { state: "passed", log: null },
    reviewerAgentId: "chief",
    comments: ["The filter uses the same date rule as the table. Good."],
    criteria: [
      { text: "The filter keeps rows on the chosen day", met: true, evidence: "filter.test.ts" },
      { text: "The range includes the end day", met: null, evidence: null },
    ],
    files: [
      {
        path: "src/report/filter.ts",
        oldPath: null,
        kind: "modified",
        added: 12,
        removed: 3,
        binary: false,
        tooLarge: false,
        patch: "-  return rows.filter((row) => row.day > start);\n+  return rows.filter((row) => row.day >= start);\n",
      },
    ],
    commits: [
      {
        sha: "4f2a9c1e0b7d",
        title: "Fix the date filter: step 2",
        time: at(20),
        added: 12,
        removed: 3,
        byPerson: false,
      },
    ],
    tokens: null,
    costUsd: null,
    blocked: null,
    error: null,
    copyKept: false,
  };
  return { overview, activity, review };
}

export function emptyProjectActivity(channelId: string): ProjectActivity {
  return {
    channelId,
    running: 0,
    threadLimit: 4,
    tasks: [],
    plan: [],
    planFailures: [],
    commits24h: 0,
    doneToday: 0,
    hourly: Array.from({ length: 24 }, () => 0),
    daily: Array.from({ length: 14 }, () => 0),
    cells: [],
  };
}
