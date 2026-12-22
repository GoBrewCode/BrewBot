import { isSlpcTeamCreateInput, type SlpcTeamCreateInput, type SlpcTeamDiscardInput } from "@brewbot/contracts/ipc";
import { isDynamicRecord, isString } from "@brewbot/contracts/runtime-values";
import { sourceText } from "@brewbot/i18n/source";
import { SlpcTeamError, type SlpcTeamService } from "../slpc-team/slpc-team-service";
import type { IpcGroupHandlers } from "./define-ipc-group";
import { scopedHandler, scopedQueryHandler } from "./scoped-handler";

interface SlpcTeamIpcDependencies {
  slpcTeam: SlpcTeamService;
}

function invalid(): never {
  throw Object.assign(new Error(sourceText("error.slpcTeam.invalid")), { code: "error.slpcTeam.invalid" });
}

function noRemote(): never {
  throw Object.assign(new Error(sourceText("error.slpcTeam.remote")), { code: "error.slpcTeam.remote" });
}

function parseCreate(value: unknown): SlpcTeamCreateInput {
  if (!isSlpcTeamCreateInput(value)) invalid();
  return value;
}

function parseDiscard(value: unknown): SlpcTeamDiscardInput {
  if (!isDynamicRecord(value) || !isString(value.teamId)) invalid();
  return { teamId: value.teamId };
}

function asIpcError(error: unknown): Error {
  if (!(error instanceof SlpcTeamError)) return error instanceof Error ? error : new Error(String(error));
  return Object.assign(new Error(error.message), {
    code: error.code,
    step: error.step,
    seat: error.seat,
    provider: error.provider,
  });
}

async function relay<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    throw asIpcError(error);
  }
}

export function slpcTeamIpcHandlers({ slpcTeam }: SlpcTeamIpcDependencies): Pick<IpcGroupHandlers, "slpcTeam"> {
  return {
    slpcTeam: {
      defaults: scopedQueryHandler({
        local: () => slpcTeam.defaults(),
        remote: noRemote,
      }),
      pending: scopedQueryHandler({
        local: () => relay(() => slpcTeam.pending()),
        remote: noRemote,
      }),
      create: scopedHandler(parseCreate, {
        local: (input) => relay(() => slpcTeam.create(input)),
        remote: noRemote,
      }),
      discard: scopedHandler(parseDiscard, {
        local: (input) => relay(() => slpcTeam.discard(input)),
        remote: noRemote,
      }),
    },
  };
}
