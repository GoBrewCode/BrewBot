import type { AgentTask, AgentTasksSnapshot } from "@brewbot/contracts/ipc";
import { beforeEach, expect, it, vi } from "vitest";
import { projectTasksSource } from "./project-threads";
import type { TasksSource } from "./tasks-port";

const task = (id: string): AgentTask => ({
  id,
  agentId: "bot",
  threadId: id,
  origin: "user",
  title: id,
  state: "idle",
  outcome: null,
  hold: null,
  activeTurnId: null,
  progress: null,
  error: null,
  queuedMessages: [],
  createdAt: "2026-12-26T00:00:00.000Z",
  updatedAt: "2026-12-26T00:00:00.000Z",
  closedAt: null,
});

beforeEach(() => localStorage.clear());

it("a thread started in a project shows only there; an older thread shows in each project of its bot", async () => {
  const snapshot: AgentTasksSnapshot = { agentId: "bot", tasks: [task("old"), task("new")], limit: 10 };
  const source: TasksSource = {
    list: vi.fn(async () => snapshot),
    read: vi.fn(),
    start: vi.fn(async () => task("new")),
    send: vi.fn(),
    stop: vi.fn(),
    close: vi.fn(),
    reopen: vi.fn(),
    onEvent: vi.fn(() => () => {}),
  };
  const first = projectTasksSource(source, "first");
  await first.start({ agentId: "bot", text: "new" }, "local");
  const titles = async (channelId: string) =>
    (await projectTasksSource(source, channelId).list("bot", "local")).tasks.map(({ id }) => id);
  expect(await titles("first")).toEqual(["old", "new"]);
  expect(await titles("second")).toEqual(["old"]);
});
