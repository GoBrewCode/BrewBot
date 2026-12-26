import {
  nodeAgentId,
  WORKFLOW_GROUP_FIELDS,
  type WorkflowDetail,
  type WorkflowGraph,
  type WorkflowNode,
  type WorkflowRunDetail,
} from "@brewbot/contracts/ipc";
import type { SlpcSeatChoice } from "@brewbot/ui/features/slpc-board/SlpcOrgConnectDialog";
import { type SlpcOrgWorkflow, type SlpcSeat, seatKey } from "@brewbot/ui/features/slpc-board/slpc-org-seat";
import { createEffect, createSignal } from "solid-js";
import type { WorkflowHost } from "../workflows/workflows-port";

export type SlpcOrgWorkflowHost = Pick<WorkflowHost, "onChanged"> & {
  workflows: Pick<
    WorkflowHost["workflows"],
    "list" | "get" | "create" | "rename" | "saveGraph" | "delete" | "startRun" | "stopAllRuns" | "runs"
  >;
};

export interface SlpcConnection {
  from: SlpcSeatChoice;
  to: SlpcSeatChoice;
  toTask: string;
}

const STEP_WIDTH = 480;
const RESULT_TOP = 520;

function nodeSeat(node: WorkflowNode | undefined): SlpcSeat | null {
  const agentId = node ? nodeAgentId(node) : null;
  const channelId = node?.fields[WORKFLOW_GROUP_FIELDS.id];
  return agentId !== null && typeof channelId === "string" ? { channelId, agentId } : null;
}

function firstSeatNode(graph: WorkflowGraph): WorkflowNode | undefined {
  const seats = graph.nodes.filter((node) => nodeSeat(node) !== null);
  return seats.find(
    (node) => !graph.edges.some((edge) => edge.to === node.id && seats.some(({ id }) => id === edge.from)),
  );
}

export function orgWorkflowOf({ summary, graph }: WorkflowDetail, last?: WorkflowRunDetail): SlpcOrgWorkflow | null {
  const seats = new Map(
    graph.nodes.flatMap((node) => {
      const seat = nodeSeat(node);
      return seat ? [[node.id, seat] as const] : [];
    }),
  );
  const links = graph.edges.flatMap((edge) => {
    const from = seats.get(edge.from);
    const to = seats.get(edge.to);
    return from && to && from.channelId !== to.channelId ? [{ from, to }] : [];
  });
  if (links.length === 0) return null;
  return {
    id: summary.id,
    title: summary.title,
    seats: [...seats.values()],
    links,
    status: summary.lastRun?.status ?? null,
    task: String(firstSeatNode(graph)?.fields.task ?? ""),
    steps: [...seats].map(([id, seat]) => {
      const step = last?.steps.findLast((entry) => entry.nodeId === id);
      return { id, seat, status: step?.status ?? null, text: step?.error ?? step?.output ?? "" };
    }),
  };
}

export function lastSeatNode(graph: WorkflowGraph, seat: SlpcSeat): WorkflowNode | undefined {
  return graph.nodes.find((node) => {
    const own = nodeSeat(node);
    if (own === null || seatKey(own) !== seatKey(seat)) return false;
    return !graph.edges.some(
      (edge) => edge.from === node.id && graph.nodes.find((next) => next.id === edge.to)?.kind !== "output",
    );
  });
}

function withStep(graph: WorkflowGraph, fromNodeId: string, seat: SlpcSeatChoice, task: string): WorkflowGraph {
  const id = crypto.randomUUID();
  const resultId = crypto.randomUUID();
  const x = Math.max(...graph.nodes.map((node) => node.at.x)) + STEP_WIDTH;
  const group = { [WORKFLOW_GROUP_FIELDS.id]: seat.channelId, [WORKFLOW_GROUP_FIELDS.name]: seat.department };
  const link = (from: string, to: string) => ({ id: `${from}>${to}:text`, from, to, type: "text" as const });
  return {
    ...graph,
    nodes: [
      ...graph.nodes,
      { id, kind: "agent", at: { x, y: 0 }, fields: { ...group, agentId: seat.agentId, task } },
      {
        id: resultId,
        kind: "output",
        at: { x, y: RESULT_TOP },
        fields: { ...group, target: "chat-channel", channelId: seat.channelId },
      },
    ],
    edges: [...graph.edges, link(fromNodeId, id), link(id, resultId)],
  };
}

export function connectedGraph(existing: WorkflowGraph | null, connection: SlpcConnection): WorkflowGraph {
  let graph = existing;
  let last = graph ? lastSeatNode(graph, connection.from) : undefined;
  if (!graph || !last) {
    const startId = crypto.randomUUID();
    graph = {
      nodes: [{ id: startId, kind: "trigger", at: { x: 0, y: 0 }, fields: { trigger: "manual" } }],
      edges: [],
      strokes: [],
    };
    graph = withStep(graph, startId, connection.from, "");
    last = graph.nodes[1];
  }
  return last ? withStep(graph, last.id, connection.to, connection.toTask) : graph;
}

export function createSlpcOrgLinks(input: { host: SlpcOrgWorkflowHost | undefined; active: () => boolean }) {
  const [details, setDetails] = createSignal<readonly WorkflowDetail[]>([]);
  const [runs, setRuns] = createSignal<ReadonlyMap<string, WorkflowRunDetail>>(new Map());
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal<unknown>();
  let generation = 0;

  async function read(host: SlpcOrgWorkflowHost): Promise<void> {
    generation += 1;
    const request = generation;
    try {
      const list = await host.workflows.list();
      const next = await Promise.all(list.map(({ id }) => host.workflows.get(id).catch(() => null)));
      const known = next.filter((detail) => detail !== null);
      const ran = known.filter((detail) => detail.summary.lastRun !== null && orgWorkflowOf(detail) !== null);
      const lastRuns = await Promise.all(
        ran.map(async ({ summary: { id } }) => {
          const page = await host.workflows.runs({ workflowId: id, limit: 1 }).catch(() => null);
          return page?.runs[0] ? [[id, page.runs[0]] as const] : [];
        }),
      );
      if (request !== generation) return;
      setRuns(new Map(lastRuns.flat()));
      setDetails(known);
    } catch (caught) {
      if (request === generation) setError(caught);
    }
  }

  createEffect(
    () => (input.active() ? input.host : undefined),
    (host) => {
      if (!host) return;
      void read(host);
      const stop = host.onChanged(() => void read(host));
      return () => {
        generation += 1;
        stop();
      };
    },
  );

  async function change<Result>(work: (host: SlpcOrgWorkflowHost) => Promise<Result>): Promise<Result | undefined> {
    const { host } = input;
    if (!host || busy()) return undefined;
    setBusy(true);
    setError(undefined);
    try {
      const result = await work(host);
      await read(host);
      return result;
    } catch (caught) {
      setError(caught);
      return undefined;
    } finally {
      setBusy(false);
    }
  }

  const endingAt = (seat: SlpcSeat) =>
    details().find(
      (detail) =>
        !detail.needsNewerApp && orgWorkflowOf(detail) !== null && lastSeatNode(detail.graph, seat) !== undefined,
    )?.summary;

  return {
    workflows: () => details().flatMap((detail) => orgWorkflowOf(detail, runs().get(detail.summary.id)) ?? []),
    busy,
    error,
    clearError: () => setError(undefined),
    endingAt,
    connect: (connection: SlpcConnection) =>
      change(async ({ workflows }) => {
        const workflowId = endingAt(connection.from)?.id;
        const pair = `${connection.from.name} → ${connection.to.name}`;
        if (workflowId === undefined) {
          const created = await workflows.create({ title: pair, graph: connectedGraph(null, connection) });
          return created.summary.id;
        }
        const detail = await workflows.get(workflowId);
        if (!lastSeatNode(detail.graph, connection.from)) throw new Error("error.workflow.nodeMissing");
        const saved = await workflows.saveGraph({
          workflowId,
          baseRevision: detail.revision,
          graph: connectedGraph(detail.graph, connection),
        });
        if (!saved.ok) throw new Error("error.workflow.nodeMissing");
        if (detail.summary.title.endsWith(` → ${connection.from.name}`))
          await workflows.rename({ workflowId, title: `${detail.summary.title} → ${connection.to.name}` });
        return workflowId;
      }),
    run: (workflowId: string, task: string) =>
      change(async ({ workflows }) => {
        const { graph, revision } = await workflows.get(workflowId);
        const first = firstSeatNode(graph);
        if (!first) throw new Error("error.workflow.nodeMissing");
        if (first.fields.task !== task) {
          const nodes = graph.nodes.map((node) =>
            node.id === first.id ? { ...node, fields: { ...node.fields, task } } : node,
          );
          const saved = await workflows.saveGraph({ workflowId, baseRevision: revision, graph: { ...graph, nodes } });
          if (!saved.ok) throw new Error("error.workflow.nodeMissing");
        }
        await workflows.startRun({ workflowId, requestId: crypto.randomUUID() });
      }),
    remove: (workflowId: string) => change(({ workflows }) => workflows.delete(workflowId)),
    stop: (workflowId: string) => change(({ workflows }) => workflows.stopAllRuns(workflowId)),
  };
}
