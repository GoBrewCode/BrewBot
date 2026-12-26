import type { AgentTasksSnapshot } from "@brewbot/contracts/ipc";
import { z } from "zod";
import type { TasksSource } from "./tasks-port";

const THREAD_PROJECTS_STORAGE_KEY = "openbot:thread-projects:v1";
const threadProjectsSchema = z.record(z.string(), z.string()).catch({});

function readThreadProjects() {
  try {
    return threadProjectsSchema.parse(JSON.parse(localStorage.getItem(THREAD_PROJECTS_STORAGE_KEY) ?? "{}"));
  } catch {
    return {};
  }
}

function saveThreadProject(taskId: string, channelId: string): void {
  try {
    localStorage.setItem(THREAD_PROJECTS_STORAGE_KEY, JSON.stringify({ ...readThreadProjects(), [taskId]: channelId }));
  } catch {
    return;
  }
}

export function projectTasksSource(source: TasksSource, channelId: string): TasksSource {
  const own = (snapshot: AgentTasksSnapshot): AgentTasksSnapshot => {
    const projects = readThreadProjects();
    return { ...snapshot, tasks: snapshot.tasks.filter(({ id }) => (projects[id] ?? channelId) === channelId) };
  };
  return {
    ...source,
    list: async (agentId, serverId) => own(await source.list(agentId, serverId)),
    async start(input, serverId) {
      const task = await source.start(input, serverId);
      saveThreadProject(task.id, channelId);
      return task;
    },
    onEvent: (serverId, apply, reload) =>
      source.onEvent(
        serverId,
        (event) => apply(event.type === "agent-tasks-changed" ? { ...event, snapshot: own(event.snapshot) } : event),
        reload,
      ),
  };
}
