import {
  SLPC_LANES,
  SLPC_LIMITS,
  SLPC_PRIORITIES,
  SLPC_ROLES,
  SLPC_SEVERITIES,
  SLPC_STATES,
  SLPC_TYPES,
  SLPC_VERDICTS,
  type SlpcChange,
  type SlpcState,
} from "@brewbot/contracts/ipc";
import { Effect, Schema } from "effect";
import { z } from "zod";
import type { SlpcBoardHandle } from "../slpc-board/slpc-board";
import { type SlpcAgentCaller, SlpcBoardError } from "../slpc-board/slpc-board-handle";
import { allowedNextStates, SLPC_TRANSITION_ERROR } from "../slpc-board/slpc-rules";
import { SLPC_OFF_ERROR } from "../slpc-board/slpc-schema";
import { type BrewBotToolResponse, brewBotToolFailure, brewBotToolResult } from "./routine-tools";

class SlpcToolInputError extends Schema.TaggedError<SlpcToolInputError>()("SlpcToolInputError", {
  message: Schema.String,
}) {}

const itemId = z.number().int().min(1).max(Number.MAX_SAFE_INTEGER);
const title = z.string().trim().min(1).max(SLPC_LIMITS.title);
const body = z.string().max(SLPC_LIMITS.text);
const page = z.number().int().min(1).max(Number.MAX_SAFE_INTEGER).optional();

const editFields = {
  title: title.optional(),
  description: body.optional(),
  acceptanceCriteria: body.optional(),
  priority: z.enum(SLPC_PRIORITIES).optional(),
  severity: z.enum(SLPC_SEVERITIES).nullable().optional(),
  parentId: itemId.nullable().optional(),
  worktreePath: z.string().max(SLPC_LIMITS.path).nullable().optional(),
  worktreeBranch: z.string().max(SLPC_LIMITS.branch).nullable().optional(),
  specPath: z.string().max(SLPC_LIMITS.path).nullable().optional(),
};

const listSchema = z.strictObject({
  channelId: z.string().min(1).max(SLPC_LIMITS.channel).optional().describe("the group; defaults to your group"),
  type: z.enum(SLPC_TYPES).optional(),
  state: z.enum(SLPC_STATES).optional(),
  role: z.enum(SLPC_ROLES).optional(),
  parentId: itemId.optional(),
  assigneeAgentId: z.string().min(1).max(SLPC_LIMITS.agentId).optional(),
  assigneeLabel: z.string().trim().min(1).max(SLPC_LIMITS.label).optional(),
  text: title.optional().describe("words in the title or text"),
  page,
});
const showSchema = z.strictObject({ itemId });
const createSchema = z.strictObject({ ...editFields, type: z.enum(SLPC_TYPES), title });
const goalSchema = z.strictObject({
  channelId: z.string().min(1).max(SLPC_LIMITS.channel).describe("the channel of the department"),
  title,
  description: body.optional(),
});
const updateSchema = z.strictObject({ ...editFields, itemId });
const transitionSchema = z.strictObject({ itemId, state: z.enum(SLPC_STATES) });
const assignSchema = z.strictObject({
  itemId,
  assignee: z
    .union([
      z.strictObject({ agentId: z.string().min(1).max(SLPC_LIMITS.agentId) }),
      z.strictObject({ label: z.string().trim().min(1).max(SLPC_LIMITS.label) }),
      z.null(),
    ])
    .describe("{agentId}, {label}, or null to clear"),
});
const BOT_INTERVENTION_TYPES = ["correction", "override", "escalation"] as const;
const BOT_INTERVENTION_SOURCES = ["reviewer", "ci", "agent"] as const;
const interventionSchema = z.strictObject({
  itemId: itemId.nullable().optional(),
  type: z.enum(BOT_INTERVENTION_TYPES),
  source: z.enum(BOT_INTERVENTION_SOURCES),
  description: z.string().trim().min(1).max(SLPC_LIMITS.text),
  impact: body.optional(),
});
const verdictSchema = z.strictObject({
  itemId,
  result: z.enum(SLPC_VERDICTS),
  evidence: z.string().trim().min(1).max(SLPC_LIMITS.text),
});
const intakeSchema = z.strictObject({
  workType: z.enum(SLPC_TYPES),
  summary: z.string().trim().min(1).max(SLPC_LIMITS.text),
  lane: z.enum(SLPC_LANES),
  createItem: z.boolean(),
  parentId: itemId.nullable().optional(),
});

export const SLPC_TOOL_DEFINITIONS = [
  {
    name: "slpc_list",
    description:
      "List SLPC board items, filtered by group, type, state, role, parent, assignee or text. In a group it lists that group by default. Pages of 50.",
    shape: listSchema.shape,
  },
  {
    name: "slpc_show",
    description: "Read one SLPC item with its activity, interventions and children. Read it before you change it.",
    shape: showSchema.shape,
  },
  {
    name: "slpc_create",
    description: "Create an SLPC work item of a type, with an optional parent and fields.",
    shape: createSchema.shape,
  },
  {
    name: "slpc_goal",
    description:
      "Send a goal to a department, which is a channel with a Lead. The Lead gets a task to split it. Only the Supervisor or the Chief of staff of that channel can do this.",
    shape: goalSchema.shape,
  },
  {
    name: "slpc_update",
    description: "Change the fields of an SLPC item. Missing fields keep their value.",
    shape: updateSchema.shape,
  },
  {
    name: "slpc_transition",
    description: "Move an SLPC item to a new state. Only the moves its type allows are accepted.",
    shape: transitionSchema.shape,
  },
  {
    name: "slpc_assign",
    description: "Assign an SLPC item to an agent id or a label, or clear the assignee with null.",
    shape: assignSchema.shape,
  },
  {
    name: "slpc_intervention",
    description:
      "Record a correction, override or escalation on an item or on the board. Only a person approves an item, so approval is not available here.",
    shape: interventionSchema.shape,
  },
  {
    name: "slpc_verdict",
    description:
      "Record the QC verdict on a Resolved item: result pass or fail, with the evidence for each requirement ID. A fail sends the item back to its peer. A pass sends it to the lead, who closes it.",
    shape: verdictSchema.shape,
  },
  {
    name: "slpc_intake",
    description: "Record an intake: a new piece of work with its type and lane. It can also create the item.",
    shape: intakeSchema.shape,
  },
] as const;

export const SLPC_TOOL_NAMES: ReadonlySet<string> = new Set(SLPC_TOOL_DEFINITIONS.map((tool) => tool.name));

function failure(code: string, message: string): BrewBotToolResponse {
  return brewBotToolFailure(`${code}: ${message}`);
}

function parse<S extends z.ZodType>(schema: S, args: unknown): Effect.Effect<z.output<S>, SlpcToolInputError> {
  const result = schema.safeParse(args ?? {});
  if (result.success) return Effect.succeed(result.data);
  const message = result.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; ");
  return Effect.fail(new SlpcToolInputError({ message }));
}

// A refused transition names the moves that the item may still take. The service error carries no list.
function transitionRefused(handle: SlpcBoardHandle, id: number, error: SlpcBoardError) {
  return handle.item(id).pipe(
    Effect.map((detail) => {
      const allowed: readonly SlpcState[] = detail ? allowedNextStates(detail.item.type, detail.item.state) : [];
      const list = allowed.length > 0 ? allowed.join(", ") : "none";
      return failure(error.code, `${error.message} Allowed next states: ${list}.`);
    }),
  );
}

const dispatch = Effect.fn("SlpcBoardTool.dispatch")(function* (
  tool: string,
  args: unknown,
  caller: SlpcAgentCaller,
  handle: SlpcBoardHandle,
) {
  if (tool === "slpc_list") {
    const { page: pageNumber, ...input } = yield* parse(listSchema, args);
    const filter = { ...input, channelId: input.channelId ?? caller.channelId ?? undefined };
    return brewBotToolResult(yield* handle.items({ filter, page: pageNumber ?? 1 }));
  }
  if (tool === "slpc_show") {
    const input = yield* parse(showSchema, args);
    const detail = yield* handle.item(input.itemId);
    if (!detail) return failure("error.slpc.missing", `Work item ${input.itemId} does not exist.`);
    return brewBotToolResult(detail);
  }
  if (tool === "slpc_goal") {
    return brewBotToolResult(yield* handle.newGoalAsAgent(yield* parse(goalSchema, args), caller));
  }
  if (tool === "slpc_transition") {
    const input = yield* parse(transitionSchema, args);
    const change: SlpcChange = { kind: "transition", itemId: input.itemId, state: input.state };
    return yield* handle.applyAsAgent(change, caller).pipe(
      Effect.map((result) => brewBotToolResult(result)),
      Effect.catch((error) =>
        error instanceof SlpcBoardError && error.code === SLPC_TRANSITION_ERROR
          ? transitionRefused(handle, input.itemId, error)
          : Effect.fail(error),
      ),
    );
  }

  const change = yield* changeFor(tool, args);
  return brewBotToolResult(yield* handle.applyAsAgent(change, caller));
});

// Input of the write tools, mapped to a change. Each branch parses with its own schema.
function changeFor(tool: string, args: unknown): Effect.Effect<SlpcChange, SlpcToolInputError> {
  switch (tool) {
    case "slpc_create":
      return parse(createSchema, args).pipe(
        Effect.map(({ type, ...fields }): SlpcChange => ({ kind: "create", type, ...fields })),
      );
    case "slpc_update":
      return parse(updateSchema, args).pipe(
        Effect.map(({ itemId, ...fields }): SlpcChange => ({ kind: "update", itemId, ...fields })),
      );
    case "slpc_assign":
      return parse(assignSchema, args).pipe(
        Effect.map(({ itemId, assignee }): SlpcChange => ({ kind: "assign", itemId, assignee })),
      );
    case "slpc_intervention":
      return parse(interventionSchema, args).pipe(
        Effect.map((input): SlpcChange => ({ kind: "intervention", ...input, itemId: input.itemId ?? null })),
      );
    case "slpc_verdict":
      return parse(verdictSchema, args).pipe(Effect.map((input): SlpcChange => ({ kind: "verdict", ...input })));
    default:
      return parse(intakeSchema, args).pipe(Effect.map((input): SlpcChange => ({ kind: "intake", ...input })));
  }
}

export interface SlpcToolCaller extends SlpcAgentCaller {
  readonly fromRemoteMember: boolean;
  readonly externalChat: boolean;
}

export function handleSlpcBoardTool(
  tool: string,
  args: unknown,
  caller: SlpcToolCaller,
  handle: SlpcBoardHandle | null,
): Effect.Effect<BrewBotToolResponse> {
  if (caller.fromRemoteMember)
    return Effect.succeed(
      brewBotToolFailure(
        "A team member's message cannot use the SLPC board. Ask an owner or admin to use the Harness page.",
      ),
    );
  if (caller.externalChat)
    return Effect.succeed(
      brewBotToolFailure("The SLPC board does not work in an external chat. Use it in your own BrewBot chat."),
    );
  if (!handle?.enabled()) return Effect.succeed(failure(SLPC_OFF_ERROR, "The SLPC board is off."));
  if (!SLPC_TOOL_NAMES.has(tool)) return Effect.succeed(failure("error.slpc.invalid", `Unknown tool ${tool}.`));
  return dispatch(tool, args, caller, handle).pipe(
    Effect.catch((error) =>
      error instanceof SlpcBoardError
        ? Effect.succeed(failure(error.code, error.message))
        : Effect.succeed(failure("error.slpc.invalid", error.message)),
    ),
    Effect.catchDefect(() => Effect.succeed(brewBotToolFailure("The SLPC board could not finish this request."))),
  );
}
