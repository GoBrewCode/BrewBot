import { isWorkflowGraph, type WorkflowDetail, type WorkflowGraph, workflowGraphProblem } from "@brewbot/contracts/ipc";
import { createRoot } from "solid-js";
import { expect, it, vi } from "vitest";
import { connectedGraph, createSlpcOrgLinks, orgWorkflowOf } from "./slpc-org-links";

const seat = (channelId: string, agentId: string) => ({
  channelId,
  agentId,
  name: agentId,
  department: channelId,
});
const detail = (graph: WorkflowGraph): WorkflowDetail => ({
  summary: { id: "w", title: "w", steps: 0, updatedAt: "2026-12-26T00:00:00.000Z", lastRun: null },
  graph,
  revision: 1,
  triggers: [],
});
const tasks = { toTask: "Check it" };

it("a connection runs one bot, then a bot of another department, and posts each result in its channel", () => {
  const graph = connectedGraph(null, { from: seat("a", "builder"), to: seat("b", "research"), ...tasks });
  expect(isWorkflowGraph(graph)).toBe(true);
  expect(workflowGraphProblem(graph)).toBeNull();
  expect(graph.nodes.map((node) => node.kind)).toEqual(["trigger", "agent", "output", "agent", "output"]);
  expect(graph.nodes.filter((node) => node.kind === "output").map((node) => node.fields.channelId)).toEqual(["a", "b"]);
  expect(orgWorkflowOf(detail(graph))?.links).toEqual([
    { from: { channelId: "a", agentId: "builder" }, to: { channelId: "b", agentId: "research" } },
  ]);
});

it("a connection from the last bot adds a step to the same workflow", () => {
  const first = connectedGraph(null, { from: seat("a", "builder"), to: seat("b", "research"), ...tasks });
  const next = connectedGraph(first, { from: seat("b", "research"), to: seat("a", "builder"), ...tasks });
  expect(isWorkflowGraph(next)).toBe(true);
  expect(workflowGraphProblem(next)).toBeNull();
  expect(next.nodes.filter((node) => node.kind === "trigger")).toHaveLength(1);
  expect(orgWorkflowOf(detail(next))?.seats.map(({ agentId }) => agentId)).toEqual(["builder", "research", "builder"]);
});

it("Run gives the written work to the first department, then starts the workflow", async () => {
  const graph = connectedGraph(null, { from: seat("a", "builder"), to: seat("b", "research"), ...tasks });
  const saveGraph = vi.fn(async (_input: { graph: WorkflowGraph }) => ({ ok: true as const, revision: 2 }));
  const startRun = vi.fn(async () => ({
    run: {
      id: "r",
      workflowId: "w",
      number: 1,
      triggerNodeId: null,
      source: "manual" as const,
      status: "running" as const,
      error: null,
      startedAt: "2026-12-26T00:00:00.000Z",
      endedAt: null,
    },
    steps: [],
  }));
  const links = createRoot(() =>
    createSlpcOrgLinks({
      active: () => false,
      host: {
        onChanged: () => () => {},
        workflows: {
          list: async () => [detail(graph).summary],
          get: async () => detail(graph),
          create: async () => detail(graph),
          rename: async () => detail(graph).summary,
          saveGraph,
          delete: async () => {},
          startRun,
          stopAllRuns: async () => ({ stopped: 0 }),
          runs: async () => ({ runs: [], soloSteps: [], nextBefore: null }),
        },
      },
    }),
  );
  await links.run("w", "Write the release note");
  const saved = saveGraph.mock.calls[0]?.[0].graph;
  expect(saved && orgWorkflowOf(detail(saved))?.task).toBe("Write the release note");
  expect(saved?.nodes.filter((node) => node.kind === "agent").map((node) => node.fields.task)).toEqual([
    "Write the release note",
    "Check it",
  ]);
  expect(startRun).toHaveBeenCalledTimes(1);
});
