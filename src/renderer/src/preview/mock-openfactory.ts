import type {
  BrewBotDesktopApi,
  OpenFactoryRun,
  ProjectFolderChoice,
  ProjectSummary,
  ProjectUnassignedWork,
} from "@brewbot/contracts/ipc";

import type { MockChannelSeed } from "./mock-channels";
import { emptyProjectActivity, mockProjectActivity } from "./mock-project-activity";
import { approvedPreviewIds } from "./mock-slpc-board";

// Sample report from the pinned checker on a sample project. Preview data only.
const CRITERIA_ROWS = [
  {
    station: "find",
    id: "upkeep",
    title: "Upkeep runs on a schedule and finds its own work",
    state: "ask",
    evidence: [],
  },
  { station: "find", id: "issues", title: "Open work is listed in one place", state: "pass", evidence: [] },
  { station: "find", id: "owners", title: "Every task has an owner", state: "pass", evidence: [] },
  { station: "build", id: "tests", title: "Tests run from one command", state: "pass", evidence: [] },
  { station: "build", id: "lint", title: "Lint and format run before commit", state: "pass", evidence: [] },
  { station: "build", id: "ci", title: "CI runs on every branch", state: "pass", evidence: [] },
  { station: "build", id: "fresh-copy", title: "The folder is a git repository", state: "fail", evidence: [] },
  { station: "ship", id: "review", title: "Changes are reviewed before merge", state: "pass", evidence: [] },
  { station: "ship", id: "rollback", title: "A change can be rolled back", state: "skip", evidence: [] },
];

const MET = CRITERIA_ROWS.filter((row) => row.state === "pass").length;

const REPORT: OpenFactoryRun["report"] = {
  version: 1,
  root: "/sample/project",
  facts: { stacks: [], packageManager: null, agents: [], start: "empty" },
  rows: CRITERIA_ROWS,
  findings: [{ row: "fresh-copy", level: "missing", id: "no-git", message: "This folder isn't in git." }],
  met: MET,
  onWord: 2,
  meets: false,
  tool: "1.30.0",
};

const mockRuns: OpenFactoryRun[] = [
  {
    runId: 99,
    folder: "/Users/demo/code/sample-project",
    ranAt: new Date().toISOString(),
    report: structuredClone(REPORT),
  },
];
let mockRunSeq = 100;

export function mockOpenFactory(emit: () => void): BrewBotDesktopApi["openFactory"] {
  let nextId = 1;
  const runs = mockRuns;
  return {
    chooseFolderAndRun: async () => {
      const run: OpenFactoryRun = {
        runId: nextId++,
        folder: "/sample/project",
        ranAt: new Date().toISOString(),
        report: structuredClone(REPORT),
      };
      runs.unshift(run);
      emit();
      return run;
    },
    list: async () => runs.map((run) => structuredClone(run)),
  };
}

const UNASSIGNED_WORK: ProjectUnassignedWork[] = [
  { channelId: "ops-runbooks", name: "ops-runbooks", taskCount: 4 },
  { channelId: "mobile-app", name: "mobile-app", taskCount: 1 },
  { channelId: "data-pipeline", name: "data-pipeline", taskCount: 0 },
];

export interface MockProjectsOptions {
  failSendBack?: boolean;
  channelMemberIds?: (channelId: string) => Promise<string[] | null>;
}

export function mockProjects(options: MockProjectsOptions = {}): BrewBotDesktopApi["projects"] {
  const sample = mockProjectActivity();
  const summary = (channelId: string, name: string, rootPath: string): ProjectSummary => ({
    channelId,
    name,
    rootPath,
    folderMissing: false,
    mainBranch: "main",
    doneWhen: null,
    mode: "simple",
    testCommand: null,
    threadLimit: 4,
    models: { light: null, medium: null, heavy: null },
    createdAt: "2027-01-01T00:00:00.000Z",
    updatedAt: "2027-01-01T00:00:00.000Z",
  });
  // Preview state only: lives as long as the mock API, so add / edit / remove work across the session.
  const checked = new Map<string, { met: number; total: number }>();
  const previewFiles: Record<string, string> = {
    "src/report.ts":
      "export function since(rows: Row[], start: number) {\n  return rows.filter((row) => row.day >= start);\n}\n",
    "README.md": "# Sample project\n\nRead this first.\n",
  };
  let projects: ProjectSummary[] = [
    summary("sample-project", "sample-project", "/Users/demo/code/sample-project"),
    summary("sample-notes", "sample-notes", "/Users/demo/code/sample-notes"),
  ];
  const folder = (): ProjectFolderChoice => ({
    token: "preview-folder",
    path: "/Users/demo/code/new-app",
    suggestedName: "new-app",
    git: {
      kind: "git",
      root: "/Users/demo/code/new-app",
      mainRoot: "/Users/demo/code/new-app",
      isRoot: true,
      isLinkedWorktree: false,
      defaultBranch: "main",
      hasRemote: true,
      hasCommits: true,
    },
  });
  const unavailable = async (): Promise<never> => {
    throw new Error("Projects are not available in the preview.");
  };
  return {
    chooseFolder: async () => folder(),
    initFolder: unavailable,
    replan: unavailable,
    unassignedWork: async () => structuredClone(UNASSIGNED_WORK),
    create: async (input) => {
      const created = summary(`preview-${projects.length + 1}`, input.name, folder().path);
      projects = [...projects, created];
      return structuredClone(created);
    },
    attachFolder: unavailable,
    runCheck: async ({ channelId }) => {
      checked.set(channelId, { met: MET, total: CRITERIA_ROWS.length });
      const run: OpenFactoryRun = {
        runId: mockRunSeq++,
        folder: projects.find((project) => project.channelId === channelId)?.rootPath ?? folder().path,
        ranAt: new Date().toISOString(),
        report: structuredClone(REPORT),
      };
      mockRuns.unshift(run);
      return structuredClone(run);
    },
    list: async () => structuredClone(projects),
    update: async (input) => {
      const current = projects.find((project) => project.channelId === input.channelId);
      if (!current) throw new Error("Project not found.");
      Object.assign(current, {
        mainBranch: input.mainBranch ?? current.mainBranch,
        threadLimit: input.threadLimit ?? current.threadLimit,
      });
      return structuredClone(current);
    },
    archive: async (input) => {
      projects = projects.filter((project) => project.channelId !== input.channelId);
    },
    overview: async () =>
      structuredClone(
        await Promise.all(
          projects.map(async (project) => {
            const row = sample.overview.find((entry) => entry.channelId === project.channelId) ?? {
              channelId: project.channelId,
              agentIds: [],
              agents: [],
              needs: [],
              planItems: [],
              planTotal: 0,
              leadAgentId: null,
              running: 0,
              needsYou: 0,
              doing: null,
              commitsToday: 0,
              doneToday: 0,
              criteria: null,
            };
            const members = (await options.channelMemberIds?.(project.channelId)) ?? null;
            if (members === null) return { ...row, criteria: checked.get(project.channelId) ?? row.criteria };
            return {
              ...row,
              agentIds: members,
              agents: row.agents.filter((agent) => members.includes(agent.agentId)),
              criteria: checked.get(project.channelId) ?? row.criteria,
              planItems: row.planItems.filter((plan) => !approvedPreviewIds.has(plan.itemId)),
              planTotal: row.planItems.filter((plan) => !approvedPreviewIds.has(plan.itemId)).length,
            };
          }),
        ),
      ),
    activity: async (input) =>
      input.channelId === "sample-project" ? structuredClone(sample.activity) : emptyProjectActivity(input.channelId),
    review: async () => structuredClone(sample.review),
    stopTask: async () => undefined,
    resumeTask: async () => undefined,
    approve: async () => undefined,
    sendBack: async () => {
      if (options.failSendBack) throw new Error("The review service is offline.");
    },
    worktreeSize: async () => ({ bytes: 0 }),
    removeWorktree: async () => undefined,
    listFiles: async () => [...Object.keys(previewFiles)],
    readFile: async ({ path }) => ({ text: previewFiles[path] ?? "", hash: "preview" }),
    saveFiles: async ({ files }) => {
      if (options.failSendBack) throw new Error("The review service is offline.");
      for (const file of files) previewFiles[file.path] = file.text;
    },
    openFile: async () => undefined,
  };
}

export function sampleProjectChannels(): MockChannelSeed[] {
  const createdAt = "2027-01-01T00:00:00.000Z";
  return ["sample-project", "sample-notes"].map((id) => ({
    channel: {
      id,
      name: id,
      title: id,
      instructions: "",
      members: [{ agentId: "chief" }, { agentId: "research" }],
      leadAgentId: "chief",
      archived: false,
      revision: 1,
      createdAt,
    },
    messages: [],
  }));
}
