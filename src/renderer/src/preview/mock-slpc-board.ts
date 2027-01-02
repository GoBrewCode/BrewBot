import type {
  BrewBotDesktopApi,
  SlpcActivity,
  SlpcApplyResult,
  SlpcChannelRole,
  SlpcFactoryColumn,
  SlpcFactoryRun,
  SlpcSetRoleInput,
  SlpcState,
  SlpcWorkItem,
} from "@brewbot/contracts/ipc";
import { DEFAULT_SLPC_BOARD_SETTINGS, slpcFactoryColumnOf, slpcFactoryRunStateOf } from "@brewbot/contracts/ipc";
import { sourceText } from "@brewbot/i18n/source";
import { SLPC_BOARD_STATES } from "@brewbot/ui/features/slpc-board/slpc-board-model";

const GROUP = "preview-group";
const STAMP = "2026-12-23T09:00:00.000Z";
/** Items approved in this preview session; the factory overview drops them from its plan rows. */
export const approvedPreviewIds = new Set<number>();

function item(id: number, patch: Partial<SlpcWorkItem>): SlpcWorkItem {
  return {
    id,
    type: "Task",
    title: `Demo task ${id}`,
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
    channelId: GROUP,
    rootTaskId: null,
    approvedAt: null,
    approvedBy: null,
    goal: false,
    taskOutcome: null,
    qcTaskId: null,
    createdAt: STAMP,
    updatedAt: STAMP,
    ...patch,
  };
}

function seed(): SlpcWorkItem[] {
  return [
    item(201, {
      title: "Add the export button",
      state: "New",
      channelId: "sample-project",
      type: "Task",
      assigneeAgentId: "chief",
    }),
    item(202, {
      title: "Fix the date filter",
      state: "Active",
      channelId: "sample-project",
      type: "Task",
      assigneeAgentId: "research",
    }),
    item(203, {
      title: "Update the schema",
      state: "Resolved",
      channelId: "sample-project",
      type: "Task",
      assigneeAgentId: "research",
    }),
    item(1, {
      type: "Epic",
      title: "Demo goal",
      state: "Active",
      goal: true,
      approvedAt: STAMP,
      approvedBy: "you",
      assigneeAgentId: "demo-lead",
      rootTaskId: "demo-root-1",
    }),
    item(2, { title: "Demo task 2", parentId: 1 }),
    item(3, { title: "Demo task 3", parentId: 1 }),
    item(4, { title: "Demo task 4", parentId: 1 }),
    item(5, {
      title: "Demo task 5",
      state: "Active",
      parentId: 1,
      approvedAt: STAMP,
      approvedBy: "you",
      assigneeAgentId: "demo-peer",
      rootTaskId: "demo-root-5",
    }),
    item(6, {
      title: "Demo task 6",
      state: "Blocked",
      parentId: 1,
      approvedAt: STAMP,
      approvedBy: "you",
      assigneeAgentId: "demo-peer",
      rootTaskId: "demo-root-6",
      taskOutcome: "failed",
    }),
    item(7, {
      title: "Demo task 7",
      state: "Active",
      parentId: 1,
      approvedAt: STAMP,
      approvedBy: "you",
      assigneeAgentId: "demo-peer",
      rootTaskId: "demo-root-7",
      interruptedTaskId: "demo-root-7",
    }),
    item(10, {
      type: "Epic",
      title: "Add CSV export",
      state: "New",
      goal: true,
      channelId: "sample-project",
      approvedAt: STAMP,
      approvedBy: "you",
      assigneeAgentId: "chief",
    }),
    item(11, { title: "Add the export menu item", state: "New", parentId: 10, channelId: "sample-project" }),
    item(12, { title: "Write the CSV encoder", state: "New", parentId: 10, channelId: "sample-project" }),
    item(13, { title: "Add export tests", state: "New", parentId: 10, channelId: "sample-project" }),
    item(14, { title: "Write the CSV header", state: "New", parentId: 10, channelId: "sample-project" }),
    item(20, {
      type: "Epic",
      title: "Rework the login flow",
      state: "New",
      goal: true,
      channelId: "sample-project",
      approvedAt: STAMP,
      approvedBy: "you",
      assigneeAgentId: "chief",
    }),
  ];
}

function nextStates(entry: SlpcWorkItem): readonly SlpcState[] {
  return [...SLPC_BOARD_STATES.filter((next) => next !== entry.state), ...(entry.id === 2 ? ["Removed" as const] : [])];
}

/** Six history events of different kinds for item 1, newest first in the log. */
const HISTORY_SAMPLE: readonly SlpcActivity[] = [
  {
    id: 1,
    workItemId: 1,
    actor: "BrewBot",
    event: "updated",
    oldState: null,
    newState: null,
    detail: "project:sent back\nAdd the test",
    createdAt: "2026-12-23T09:20:00.000Z",
  },
  {
    id: 2,
    workItemId: 1,
    actor: "BrewBot",
    event: "updated",
    oldState: null,
    newState: null,
    detail: "project:pushed\n6a1f2c3",
    createdAt: "2026-12-23T09:05:00.000Z",
  },
  {
    id: 3,
    workItemId: 1,
    actor: "BrewBot",
    event: "updated",
    oldState: null,
    newState: null,
    detail: "project:approved",
    createdAt: "2026-12-23T09:00:00.000Z",
  },
  {
    id: 4,
    workItemId: 1,
    actor: "research",
    event: "review",
    oldState: null,
    newState: null,
    detail: "Review passed",
    createdAt: "2026-12-23T08:30:00.000Z",
  },
  {
    id: 5,
    workItemId: 1,
    actor: "demo-lead",
    event: "assigned",
    oldState: null,
    newState: null,
    detail: "Assigned to chief",
    createdAt: "2026-12-23T08:10:00.000Z",
  },
  {
    id: 6,
    workItemId: 1,
    actor: "demo-lead",
    event: "state_changed",
    oldState: "New",
    newState: "Active",
    detail: "",
    createdAt: "2026-12-23T08:00:00.000Z",
  },
];

export function mockSlpcBoard(emit: () => void): BrewBotDesktopApi["slpcBoard"] {
  let settings = DEFAULT_SLPC_BOARD_SETTINGS;
  let items = seed();
  let nextId = 8;
  let roles: SlpcChannelRole[] = [{ agentId: "demo-lead", role: "lead" }];
  const counts = () => {
    const stateCounts: Record<SlpcState, number> = {
      New: 0,
      Accepted: 0,
      Active: 0,
      Resolved: 0,
      Closed: 0,
      Blocked: 0,
      Removed: 0,
    };
    for (const entry of items) if (entry.state !== "Removed") stateCounts[entry.state] += 1;
    stateCounts.Removed = items.filter((entry) => entry.state === "Removed").length;
    const pendingApproval = items.filter(
      (entry) => entry.channelId !== null && entry.approvedAt === null && !entry.goal,
    ).length;
    return { stateCounts, pendingApproval, supervisorAgentId: null, chiefAgentId: null, departments: [], leaders: [] };
  };
  const changed = (result: SlpcApplyResult) => {
    emit();
    return result;
  };
  const approveEntry = (entry: { itemId: number; updatedAt: string }) => {
    const found = items.find((candidate) => candidate.id === entry.itemId);
    if (!found) return { itemId: entry.itemId, approved: false, error: sourceText("error.slpc.missing"), item: null };
    if (found.approvedAt !== null) return { itemId: found.id, approved: true, error: null, item: found };
    if (found.updatedAt !== entry.updatedAt)
      return { itemId: found.id, approved: false, error: sourceText("error.slpc.changed"), item: found };
    const next = { ...found, approvedAt: STAMP, approvedBy: "you" };
    approvedPreviewIds.add(found.id);
    items = items.map((candidate) => (candidate.id === found.id ? next : candidate));
    return { itemId: found.id, approved: true, error: null, item: next };
  };
  return {
    overview: async () => counts(),
    items: async (input) => {
      const filter = input.filter ?? {};
      const matched = items.filter(
        (entry) =>
          entry.state !== "Removed" &&
          (filter.state === undefined || entry.state === filter.state) &&
          (filter.channelId === undefined || entry.channelId === filter.channelId) &&
          (filter.parentId === undefined || entry.parentId === filter.parentId) &&
          (filter.approval !== "pending" || (entry.channelId !== null && entry.approvedAt === null && !entry.goal)),
      );
      const counted = matched.map((entry) => {
        const children = items.filter((child) => child.parentId === entry.id && child.state !== "Removed");
        return {
          ...entry,
          childTotal: children.length,
          childDone: children.filter((child) => child.state === "Closed").length,
          allowedNextStates: nextStates(entry),
        };
      });
      return { items: counted, total: counted.length, page: 1 };
    },
    item: async (input) => {
      const found = items.find((entry) => entry.id === input.itemId);
      if (!found) return null;
      return {
        item: found,
        activity: found.id === 201 ? HISTORY_SAMPLE : [],
        interventions: [],
        children: items.filter((entry) => entry.parentId === found.id),
        allowedNextStates: nextStates(found),
        ...(found.id === 1 ? { usage: { tokens: 128400, costUsd: 0.42 } } : {}),
      };
    },
    apply: async (change) => {
      if (change.kind === "update") {
        const { kind, itemId, ...fields } = change;
        const found = items.find((entry) => entry.id === itemId);
        if (!found) return changed({ itemId: null, item: null });
        const next = { ...found, ...fields, updatedAt: STAMP, approvedAt: null, approvedBy: null };
        items = items.map((entry) => (entry.id === found.id ? next : entry));
        return changed({ itemId: next.id, item: next });
      }
      if (change.kind === "transition") {
        const found = items.find((entry) => entry.id === change.itemId);
        if (!found) return changed({ itemId: null, item: null });
        const next = { ...found, state: change.state, updatedAt: STAMP };
        items = items.map((entry) => (entry.id === found.id ? next : entry));
        return changed({ itemId: next.id, item: next });
      }
      if (change.kind === "assign") {
        const found = items.find((entry) => entry.id === change.itemId);
        if (!found) return changed({ itemId: null, item: null });
        const assignee = change.assignee;
        const next = {
          ...found,
          assigneeAgentId: assignee !== null && "agentId" in assignee ? assignee.agentId : null,
          assigneeLabel: assignee !== null && "label" in assignee ? assignee.label : null,
          updatedAt: STAMP,
        };
        items = items.map((entry) => (entry.id === found.id ? next : entry));
        return changed({ itemId: next.id, item: next });
      }
      return changed({ itemId: null, item: null });
    },
    newGoal: async (input) => {
      const created = item(nextId++, {
        type: "Epic",
        title: input.title,
        description: input.description ?? "",
        state: "Active",
        goal: true,
        channelId: input.channelId,
        approvedAt: STAMP,
        approvedBy: "you",
      });
      items = [...items, created];
      return changed({ itemId: created.id, item: created });
    },
    approve: async (input) => {
      const outcomes = input.items.map(approveEntry);
      emit();
      return { items: outcomes };
    },
    dropItem: async (input) => {
      items = items.map((entry) => (entry.id === input.itemId ? { ...entry, state: "Removed" } : entry));
      return changed({ itemId: null, item: null });
    },
    deleteItem: async (input) => {
      const doomed = new Set<number>();
      const collect = (id: number) => {
        doomed.add(id);
        for (const child of items) if (child.parentId === id) collect(child.id);
      };
      collect(input.itemId);
      items = items.filter((entry) => !doomed.has(entry.id));
      return changed({ itemId: null, item: null });
    },
    askForChanges: async () => changed({ itemId: null, item: null }),
    factory: async (input) => {
      const mine = items.filter((entry) => entry.channelId === input.channelId && entry.state !== "Removed");
      const columns: Record<SlpcFactoryColumn, number> = { todo: 0, doing: 0, checking: 0, needsYou: 0, done: 0 };
      for (const entry of mine) {
        const column = slpcFactoryColumnOf(entry);
        if (column !== null) columns[column] += 1;
      }
      const active = mine.filter((entry) => entry.state === "Active" && !entry.goal);
      const agentIds = [...new Set(mine.flatMap((entry) => (entry.assigneeAgentId ? [entry.assigneeAgentId] : [])))];
      return {
        channelId: input.channelId,
        generatedAt: STAMP,
        agentCount: agentIds.length,
        agents: agentIds.map((agentId) => {
          const working = active.filter((entry) => entry.assigneeAgentId === agentId);
          return {
            agentId,
            name: agentId,
            role: roles.find((entry) => entry.agentId === agentId)?.role ?? null,
            lead: roles.some((entry) => entry.agentId === agentId && entry.role === "lead"),
            activeItemIds: working.map((entry) => entry.id),
            currentItemId: working[0]?.id ?? null,
            activeSince: working[0] ? STAMP : null,
            lastActivity: null,
          };
        }),
        columns,
        doneToday: mine.filter((entry) => entry.state === "Closed").length,
        usage: { tokens: 128400, costUsd: 0.42 },
        runtimeMs: active.length * 1_800_000,
        concurrency: { running: active.length, limit: null },
        activity: [],
      };
    },
    factorySeries: async (input) => {
      const size = input.bucket === "hour" ? 3_600_000 : 86_400_000;
      const from = Date.parse(input.from);
      const count = Math.max(0, Math.min(744, Math.ceil((Date.parse(input.to) - from) / size)));
      return {
        bucket: input.bucket,
        points: Array.from({ length: count }, (_, index) => ({
          start: new Date(from + index * size).toISOString(),
          created: index % 3,
          done: index % 2,
        })),
      };
    },
    factoryRuns: async (input) => {
      const runs = items
        .filter((entry) => entry.channelId === input.channelId && entry.state !== "Removed" && !entry.goal)
        .map(
          (entry): SlpcFactoryRun => ({
            itemId: entry.id,
            title: entry.title,
            type: entry.type,
            agentId: entry.assigneeAgentId,
            state: slpcFactoryRunStateOf(entry),
            itemState: entry.state,
            startedAt: entry.approvedAt ?? entry.createdAt,
            finishedAt: entry.state === "Closed" ? entry.updatedAt : null,
            runtimeMs: 1_800_000,
            review: entry.channelId === null ? null : { stage: entry.state === "Closed" ? "done" : "work", round: 1 },
          }),
        )
        .filter(
          (run) =>
            (input.state === undefined || run.state === input.state) &&
            (input.agentId === undefined || run.agentId === input.agentId),
        );
      return { items: runs, total: runs.length, page: input.page ?? 1 };
    },
    roles: async () => roles,
    concurrency: async () => ({ running: 0, limit: null, queue: [] }),
    setRole: async (input: SlpcSetRoleInput) => {
      roles = roles.filter(
        (entry) => entry.agentId !== input.agentId && (input.role !== "lead" || entry.role !== "lead"),
      );
      if (input.role !== null) roles = [...roles, { agentId: input.agentId, role: input.role }];
      emit();
      return roles;
    },
    enabled: async () => settings,
    setEnabled: async (input) => {
      settings = { ...settings, ...input };
      emit();
      return settings;
    },
  };
}
