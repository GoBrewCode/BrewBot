import type { Channel, ChannelMessage, SlpcChannelRole, SlpcListItem, SlpcState } from "@brewbot/contracts/ipc";
import { SLPC_BOARD_STATES } from "@brewbot/ui/features/slpc-board/slpc-board-model";
import type { MockBrewBotControls } from "../src/preview/mock-brewbot";
import type { MockChannelSeed } from "../src/preview/mock-channels";
import { MANY_AGENTS } from "./marketplace-story-support";

export const TEAM_ID = "channel-product";
const STAMP = "2026-12-26T09:00:00.000Z";

const TEAM = [
  { id: "chief", name: "Chief", role: "supervisor" },
  { id: "board-prep", name: "Board Prep", role: "chief" },
  { id: "release-manager", name: "Release Manager", role: "lead" },
  { id: "data-pipeline", name: "Data Pipeline", role: "peer" },
  { id: "research", name: "Research", role: "peer" },
  { id: "docs-writer", name: "Docs Writer", role: "peer" },
  { id: "qa", name: "QA", role: "qc" },
] as const;

const MARKETING = [
  { id: "chief", role: "supervisor" },
  { id: "board-prep", role: "chief" },
  { id: "social-media", role: "lead" },
  { id: "newsletter", role: "peer" },
  { id: "seo", role: "peer" },
  { id: "web-qa", role: "qc" },
] as const;

export const AGENTS = MANY_AGENTS.filter((agent) => [...TEAM, ...MARKETING].some((member) => member.id === agent.id));

const ROLES: SlpcChannelRole[] = TEAM.map(({ id, role }) => ({ agentId: id, role }));

const channel: Channel = {
  id: TEAM_ID,
  name: "Product team",
  title: "Product team",
  instructions: "",
  members: TEAM.map(({ id }) => ({ agentId: id })),
  leadAgentId: "release-manager",
  archived: false,
  revision: 1,
  createdAt: STAMP,
};

const LINES: readonly [string, string][] = [
  ["you", "The import stops on an empty file. Please fix it and add a test."],
  ["release-manager", "I made two tasks. @Data Pipeline takes the fix, and @QA checks the result."],
  ["data-pipeline", "I can reproduce it. The reader expects one line or more, so an empty file gives an error."],
  [
    "data-pipeline",
    "The fix is ready. An empty file now shows “This file has no rows”.\n\n- 1 file changed\n- 1 new test",
  ],
  ["qa", "@Data Pipeline I found a bug: a file with only a header still stops. I made task #14 for you."],
  ["release-manager", "Good find. @Data Pipeline, take #14 first. Then @QA checks both cases again."],
];

const messages: ChannelMessage[] = LINES.map(([id, text], index) => {
  const agent = TEAM.find((member) => member.id === id);
  const createdAt = new Date(Date.parse(STAMP) + index * 180_000).toISOString();
  return {
    id: `team-${index}`,
    channelId: TEAM_ID,
    sequence: index + 1,
    author: agent ? { kind: "agent", id, name: agent.name } : { kind: "member", id: "local", name: "You" },
    taskId: null,
    superseded: false,
    message: {
      id: `team-${index}`,
      author: agent ? "assistant" : "user",
      text,
      createdAt,
      status: "completed",
      ...(agent ? { senderAgentId: id } : {}),
    },
  };
});

export const CHANNEL_SEEDS: MockChannelSeed[] = [
  { channel, messages },
  {
    channel: {
      ...channel,
      id: "channel-marketing",
      name: "Marketing",
      title: "Marketing",
      members: MARKETING.map(({ id }) => ({ agentId: id })),
      leadAgentId: "social-media",
    },
    messages: [],
  },
];

const WORK: readonly [number, SlpcListItem["type"], string, SlpcState, string | null, SlpcListItem["priority"]][] = [
  [10, "Epic", "Import works with every file", "Active", "release-manager", "P1"],
  [11, "Task", "Reproduce the empty file error", "Closed", "data-pipeline", "P1"],
  [12, "Task", "Show a message when a file has no rows", "Resolved", "data-pipeline", "P1"],
  [13, "Task", "Check the import with an empty file", "Active", "qa", "P2"],
  [14, "Bug", "A file with only a header stops the import", "Active", "data-pipeline", "P1"],
  [15, "Task", "Import a file with more than 100,000 rows without a pause", "New", null, "P2"],
  [16, "Task", "Keep the column order after an import", "New", null, "P3"],
  [17, "Task", "Read files with a Windows line end", "Active", "research", "P2"],
  [18, "Task", "Import from a shared drive", "Blocked", "release-manager", "P3"],
  [19, "Task", "Name the column in the error message", "Closed", "docs-writer", "P3"],
];

const ITEMS: readonly SlpcListItem[] = WORK.map(([id, type, title, state, owner, priority]) => ({
  id,
  type,
  title,
  state,
  priority,
  description: "",
  acceptanceCriteria: "",
  severity: null,
  parentId: id === 10 ? null : 10,
  assigneeAgentId: owner,
  assigneeLabel: null,
  worktreePath: null,
  worktreeBranch: null,
  specPath: null,
  channelId: TEAM_ID,
  rootTaskId: null,
  approvedAt: STAMP,
  approvedBy: "you",
  goal: id === 10,
  taskOutcome: null,
  qcTaskId: null,
  createdAt: STAMP,
  updatedAt: STAMP,
  childTotal: id === 10 ? 9 : 0,
  childDone: id === 10 ? 2 : 0,
  allowedNextStates: SLPC_BOARD_STATES.filter((next) => next !== state),
}));

export function setupTeam(mock: MockBrewBotControls): void {
  const board = mock.api.slpcBoard;
  mock.api.slpcBoard = {
    ...board,
    roles: async ({ channelId }) =>
      channelId === TEAM_ID ? ROLES : MARKETING.map(({ id, role }) => ({ agentId: id, role })),
    item: async ({ itemId }) => {
      const item = ITEMS.find((entry) => entry.id === itemId);
      if (!item) return null;
      return {
        item,
        activity: [],
        interventions: [],
        children: ITEMS.filter((entry) => entry.parentId === itemId),
        allowedNextStates: item.allowedNextStates,
      };
    },
    overview: async () => ({
      ...(await board.overview()),
      pendingApproval: 0,
      supervisorAgentId: "chief",
      chiefAgentId: "board-prep",
      leaders: [
        { agentId: "data-pipeline", done: 7 },
        { agentId: "research", done: 5 },
        { agentId: "qa", done: 3 },
      ],
      departments: [
        { channelId: TEAM_ID, total: 9, done: 2, blocked: 1, pendingApproval: 0 },
        { channelId: "channel-marketing", total: 5, done: 4, blocked: 0, pendingApproval: 1 },
      ],
      stateCounts: {
        New: 0,
        Accepted: 0,
        Active: 0,
        Resolved: 0,
        Closed: 0,
        Blocked: 0,
        Removed: 0,
        ...Object.fromEntries(
          SLPC_BOARD_STATES.map((state) => [state, ITEMS.filter((item) => item.state === state).length]),
        ),
      },
    }),
    items: async ({ filter = {} }) => {
      const items = ITEMS.filter(
        (item) =>
          (filter.channelId === undefined || item.channelId === filter.channelId) &&
          (filter.state === undefined || item.state === filter.state) &&
          filter.approval !== "pending" &&
          (filter.parentId === undefined || item.parentId === filter.parentId),
      );
      return { items: [...items], total: items.length, page: 1 };
    },
  };
}
