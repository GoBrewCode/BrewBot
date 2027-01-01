import type { SlpcBoardSettings, SlpcItemDetail, SlpcWorkItem } from "@brewbot/contracts/ipc";
import {
  SLPC_BOARD_CAPABILITY,
  SLPC_BOARD_ROUTES,
  SLPC_FACTORY_CAPABILITY,
  SLPC_FACTORY_ROUTES,
} from "@brewbot/contracts/team-protocol/slpc-board-v1";
import { sourceText } from "@brewbot/i18n/source";
import { Effect } from "effect";
import { SlpcBoardError } from "../../backend/slpc-board/slpc-board-handle";
import { SYSTEM_ACTOR } from "../../backend/slpc-board/slpc-review";
import {
  parseSlpcApprove,
  parseSlpcAsk,
  parseSlpcBoardSettings,
  parseSlpcChange,
  parseSlpcChannel,
  parseSlpcFactory,
  parseSlpcFactoryRuns,
  parseSlpcFactorySeries,
  parseSlpcItem,
  parseSlpcItems,
  parseSlpcNewGoal,
  parseSlpcSetRole,
  SLPC_LOCAL_ACTOR,
} from "../ipc/slpc-board-inputs";
import type { TeamApiSlpcBoard } from "./dependencies";
import { HttpError } from "./http-error";
import type { RouteOutcome, TeamApiRequestContext } from "./request-context";
import { readJson, requireAdmin } from "./request-helpers";

const PATHS: ReadonlySet<string> = new Set(Object.values(SLPC_BOARD_ROUTES));
const FACTORY_PATHS: ReadonlySet<string> = new Set(Object.values(SLPC_FACTORY_ROUTES));
const ACTOR_NAME_LIMIT = 200;

function parse<A>(decode: (value: unknown) => A, body: unknown): A {
  try {
    return decode(body);
  } catch (error) {
    throw new HttpError(400, error instanceof Error ? error.message : sourceText("error.slpc.invalid"));
  }
}

async function run<A>(operation: Effect.Effect<A, SlpcBoardError>): Promise<A> {
  try {
    return await Effect.runPromise(operation);
  } catch (error) {
    if (error instanceof SlpcBoardError)
      throw new HttpError(error.code === "error.slpc.missing" ? 404 : 400, error.message);
    throw error;
  }
}

function namedDetail(detail: SlpcItemDetail | null, hostPerson: string): SlpcItemDetail | null {
  if (detail === null) return null;
  const named = (item: SlpcWorkItem): SlpcWorkItem =>
    item.approvedBy === SLPC_LOCAL_ACTOR ? { ...item, approvedBy: hostPerson } : item;
  return {
    ...detail,
    item: named(detail.item),
    children: detail.children.map(named),
    activity: detail.activity.map((entry) =>
      entry.actor === SLPC_LOCAL_ACTOR ? { ...entry, actor: hostPerson } : entry,
    ),
  };
}

/**
 * slpc-board-v1 clients of earlier releases refuse a settings key that they do not know, so the
 * running limits stay out of this route. The factory summary gives the limit of each channel.
 */
function v1Settings({ runningLimits: _limits, ...settings }: SlpcBoardSettings): SlpcBoardSettings {
  return settings;
}

export async function routeSlpcBoard(
  context: TeamApiRequestContext,
  board: TeamApiSlpcBoard | undefined,
): Promise<RouteOutcome> {
  const { method, url, capabilities, member, request, json } = context;
  const path = url.pathname;
  if (method === "POST" && FACTORY_PATHS.has(path)) return routeSlpcFactory(context, board);
  if (method !== "POST" || !PATHS.has(path)) return "unmatched";
  if (!board || !capabilities.has(SLPC_BOARD_CAPABILITY))
    throw new HttpError(400, sourceText("error.slpc.serverTooOld"));
  requireAdmin(member);
  const body = await readJson(request);
  const name = (member.name?.trim() || member.email || member.username).slice(0, ACTOR_NAME_LIMIT);
  // The board reads these two names as its own notes and as the person at the host.
  const actor = name === SYSTEM_ACTOR || name === SLPC_LOCAL_ACTOR ? `${name} (${member.username})` : name;
  switch (path) {
    case SLPC_BOARD_ROUTES.overview:
      return json(200, await run(board.overview()));
    case SLPC_BOARD_ROUTES.items:
      return json(200, await run(board.items(parse(parseSlpcItems, body))));
    case SLPC_BOARD_ROUTES.item:
      return json(200, namedDetail(await run(board.item(parse(parseSlpcItem, body).itemId)), board.hostPerson()));
    case SLPC_BOARD_ROUTES.apply:
      return json(200, await run(board.apply(parse(parseSlpcChange, body), actor)));
    case SLPC_BOARD_ROUTES.enabled:
      return json(200, v1Settings(await run(board.settings())));
    case SLPC_BOARD_ROUTES.setEnabled:
      return json(200, v1Settings(await run(board.setSettings(parse(parseSlpcBoardSettings, body)))));
    case SLPC_BOARD_ROUTES.roles:
      return json(200, await run(board.roles(parse(parseSlpcChannel, body).channelId)));
    case SLPC_BOARD_ROUTES.setRole: {
      const input = parse(parseSlpcSetRole, body);
      const roles = await run(board.setRole(input));
      if (input.role !== null) await board.installTeamSkills(input.channelId);
      return json(200, roles);
    }
    case SLPC_BOARD_ROUTES.newGoal:
      return json(200, await run(board.newGoal(parse(parseSlpcNewGoal, body), actor)));
    case SLPC_BOARD_ROUTES.approve:
      return json(200, await run(board.approve(parse(parseSlpcApprove, body), actor)));
    case SLPC_BOARD_ROUTES.dropItem:
      return json(200, await run(board.dropItem(parse(parseSlpcItem, body).itemId, actor)));
    case SLPC_BOARD_ROUTES.deleteItem:
      return json(200, await run(board.deleteItem(parse(parseSlpcItem, body).itemId)));
    default:
      return json(
        200,
        await run(board.askForChanges(parse(parseSlpcAsk, body), actor, { id: member.id, name: actor })),
      );
  }
}

async function routeSlpcFactory(
  context: TeamApiRequestContext,
  board: TeamApiSlpcBoard | undefined,
): Promise<RouteOutcome> {
  const { url, capabilities, member, request, json } = context;
  if (!board || !capabilities.has(SLPC_FACTORY_CAPABILITY))
    throw new HttpError(400, sourceText("error.slpc.serverTooOld"));
  requireAdmin(member);
  const body = await readJson(request);
  switch (url.pathname) {
    case SLPC_FACTORY_ROUTES.factory:
      return json(200, await run(board.factory(parse(parseSlpcFactory, body))));
    case SLPC_FACTORY_ROUTES.factorySeries:
      return json(200, await run(board.factorySeries(parse(parseSlpcFactorySeries, body))));
    default:
      return json(200, await run(board.factoryRuns(parse(parseSlpcFactoryRuns, body))));
  }
}
