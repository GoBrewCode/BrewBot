import { isOpenableAttachmentName } from "@brewbot/contracts/attachment-files";
import { INPUT_LIMITS } from "@brewbot/contracts/input-limits";
import type {
  ProjectActivityInput,
  ProjectApproveInput,
  ProjectArchiveInput,
  ProjectAttachInput,
  ProjectCreateInput,
  ProjectDocumentAddInput,
  ProjectDocumentInput,
  ProjectDocumentListInput,
  ProjectFileInput,
  ProjectInitInput,
  ProjectMode,
  ProjectModels,
  ProjectReplanInput,
  ProjectReviewInput,
  ProjectRunCheckInput,
  ProjectSaveFilesInput,
  ProjectSendBackInput,
  ProjectUpdateInput,
  WorkspaceImportRunInput,
} from "@brewbot/contracts/ipc";
import { PROJECT_DOCUMENT_SECTIONS } from "@brewbot/contracts/ipc";
import { type DynamicRecord, isBoolean, isDynamicRecord } from "@brewbot/contracts/runtime-values";
import { requireString } from "./validation";

const TOKEN_LIMIT = 100;
const NAME_LIMIT = 80;
const BRANCH_LIMIT = 255;
const MEMBER_LIMIT = 200;
const MODEL_LIMIT = 200;
const COMMAND_LIMIT = 1000;
const SHA_LIMIT = 100;
const REASON_LIMIT = 2000;
const PATH_LIMIT = 1000;
const DONE_WHEN_LIMIT = 4000;
const PROJECT_NAME_LIMIT = 255;
const PROJECT_NAME_COUNT_LIMIT = 500;

function invalid(name: string): never {
  throw new Error(`Invalid ${name} input.`);
}

function mode(value: unknown): ProjectMode {
  if (value === "simple" || value === "slpc") return value;
  return invalid("project mode");
}

function nullableText(value: unknown, limit: number, field: string): string | null {
  if (value === null) return null;
  return requireString(value, field, limit);
}

function optionalModels(value: unknown): ProjectModels | undefined {
  if (value === undefined) return undefined;
  if (!isDynamicRecord(value)) invalid("project models");
  return {
    light: nullableText(value.light, MODEL_LIMIT, "models.light"),
    medium: nullableText(value.medium, MODEL_LIMIT, "models.medium"),
    heavy: nullableText(value.heavy, MODEL_LIMIT, "models.heavy"),
  };
}

function parseBase(value: unknown, name: string): DynamicRecord {
  if (!isDynamicRecord(value)) invalid(name);
  return value;
}

export function parseProjectInitInput(value: unknown): ProjectInitInput {
  const input = parseBase(value, "project init");
  return { token: requireString(input.token, "token", TOKEN_LIMIT) };
}

export function parseProjectArchiveInput(value: unknown): ProjectArchiveInput {
  const input = parseBase(value, "project archive");
  return { channelId: requireString(input.channelId, "channelId", INPUT_LIMITS.identifier) };
}

export function parseProjectRunCheckInput(value: unknown): ProjectRunCheckInput {
  const input = parseBase(value, "project run check");
  return { channelId: requireString(input.channelId, "channelId", INPUT_LIMITS.identifier) };
}

export function parseProjectCreateInput(value: unknown): ProjectCreateInput {
  const input = parseBase(value, "project create");
  if (
    !Array.isArray(input.memberAgentIds) ||
    input.memberAgentIds.length === 0 ||
    input.memberAgentIds.length > MEMBER_LIMIT
  )
    invalid("project members");
  if (!isBoolean(input.useRepoRoot)) invalid("project create");
  return {
    token: requireString(input.token, "token", TOKEN_LIMIT),
    name: requireString(input.name, "name", NAME_LIMIT),
    mainBranch: requireString(input.mainBranch, "mainBranch", BRANCH_LIMIT),
    mode: mode(input.mode),
    memberAgentIds: input.memberAgentIds.map((id) => requireString(id, "memberAgentId", INPUT_LIMITS.identifier)),
    leadAgentId: requireString(input.leadAgentId, "leadAgentId", INPUT_LIMITS.identifier),
    useRepoRoot: input.useRepoRoot,
  };
}

export function parseProjectAttachInput(value: unknown): ProjectAttachInput {
  const input = parseBase(value, "project attach");
  if (!isBoolean(input.useRepoRoot) || !isBoolean(input.keepInstructions)) invalid("project attach");
  return {
    token: requireString(input.token, "token", TOKEN_LIMIT),
    channelId: requireString(input.channelId, "channelId", INPUT_LIMITS.identifier),
    mainBranch: requireString(input.mainBranch, "mainBranch", BRANCH_LIMIT),
    mode: mode(input.mode),
    useRepoRoot: input.useRepoRoot,
    keepInstructions: input.keepInstructions,
  };
}

export function parseProjectActivityInput(value: unknown): ProjectActivityInput {
  const input = parseBase(value, "project activity");
  return { channelId: requireString(input.channelId, "channelId", INPUT_LIMITS.identifier) };
}

function reviewTarget(input: DynamicRecord): ProjectReviewInput {
  if (typeof input.itemId !== "number" || !Number.isSafeInteger(input.itemId) || input.itemId < 1)
    invalid("project review item");
  return {
    channelId: requireString(input.channelId, "channelId", INPUT_LIMITS.identifier),
    itemId: input.itemId,
  };
}

export function parseProjectReviewInput(value: unknown): ProjectReviewInput {
  return reviewTarget(parseBase(value, "project review"));
}

export function parseProjectApproveInput(value: unknown): ProjectApproveInput {
  const input = parseBase(value, "project approve");
  return { ...reviewTarget(input), headSha: requireString(input.headSha, "headSha", SHA_LIMIT) };
}

export function parseProjectSendBackInput(value: unknown): ProjectSendBackInput {
  const input = parseBase(value, "project send back");
  const sendBack: ProjectSendBackInput = {
    ...reviewTarget(input),
    reason: requireString(input.reason, "reason", REASON_LIMIT),
  };
  if (input.rule !== undefined) sendBack.rule = requireString(input.rule, "rule", INPUT_LIMITS.projectRule);
  return sendBack;
}

export function parseProjectReplanInput(value: unknown): ProjectReplanInput {
  const input = parseBase(value, "project replan");
  if (typeof input.goalId !== "number" || !Number.isSafeInteger(input.goalId) || input.goalId < 1)
    invalid("project goal");
  const message = input.message === undefined ? "" : requireString(input.message, "message", REASON_LIMIT);
  return {
    channelId: requireString(input.channelId, "channelId", INPUT_LIMITS.identifier),
    goalId: input.goalId,
    message,
  };
}

export function parseProjectFileInput(value: unknown): ProjectFileInput {
  const input = parseBase(value, "project file");
  return { ...reviewTarget(input), path: requireString(input.path, "path", PATH_LIMIT) };
}

export function parseProjectSaveFilesInput(value: unknown): ProjectSaveFilesInput {
  const input = parseBase(value, "project files");
  const { files } = input;
  if (!Array.isArray(files) || files.length === 0 || files.length > INPUT_LIMITS.projectFileEdits)
    invalid("project files");
  const edits = files.map((file) => {
    const edit = parseBase(file, "project file");
    if (typeof edit.text !== "string" || edit.text.length > INPUT_LIMITS.projectFileText) invalid("project file text");
    return {
      path: requireString(edit.path, "path", PATH_LIMIT),
      hash: requireString(edit.hash, "hash", SHA_LIMIT),
      text: edit.text,
    };
  });
  if (new Set(edits.map((edit) => edit.path)).size !== edits.length) invalid("project files");
  return { ...reviewTarget(input), headSha: requireString(input.headSha, "headSha", SHA_LIMIT), files: edits };
}

export function parseProjectUpdateInput(value: unknown): ProjectUpdateInput {
  const input = parseBase(value, "project update");
  const update: ProjectUpdateInput = {
    channelId: requireString(input.channelId, "channelId", INPUT_LIMITS.identifier),
  };
  if (input.mainBranch !== undefined) update.mainBranch = requireString(input.mainBranch, "mainBranch", BRANCH_LIMIT);
  if (input.mode !== undefined) update.mode = mode(input.mode);
  if (input.testCommand !== undefined)
    update.testCommand = nullableText(input.testCommand, COMMAND_LIMIT, "testCommand");
  if (input.doneWhen !== undefined) update.doneWhen = nullableText(input.doneWhen, DONE_WHEN_LIMIT, "doneWhen");
  if (input.threadLimit !== undefined) {
    if (typeof input.threadLimit !== "number" || !Number.isInteger(input.threadLimit)) invalid("thread limit");
    update.threadLimit = input.threadLimit;
  }
  const models = optionalModels(input.models);
  if (models) update.models = models;
  return update;
}

export async function openProjectFile(
  path: string,
  shell: { openPath(path: string): Promise<string>; showItemInFolder(path: string): void },
): Promise<void> {
  if (!isOpenableAttachmentName(path)) return shell.showItemInFolder(path);
  const error = await shell.openPath(path);
  if (error !== "") throw new Error(error);
}

export function parseWorkspaceImportRunInput(value: unknown): WorkspaceImportRunInput {
  const input = parseBase(value, "workspace import");
  if (!Array.isArray(input.projectNames) || input.projectNames.length > PROJECT_NAME_COUNT_LIMIT)
    invalid("workspace import projects");
  if (!isBoolean(input.includeUnassigned)) invalid("workspace import");
  return {
    token: requireString(input.token, "token", TOKEN_LIMIT),
    channelId: requireString(input.channelId, "channelId", INPUT_LIMITS.identifier),
    projectNames: input.projectNames.map((name) => requireString(name, "projectName", PROJECT_NAME_LIMIT)),
    includeUnassigned: input.includeUnassigned,
  };
}

export function parseProjectDocumentListInput(value: unknown): ProjectDocumentListInput {
  const input = parseBase(value, "project documents");
  return { channelId: requireString(input.channelId, "channelId", INPUT_LIMITS.identifier) };
}

export function parseProjectDocumentAddInput(value: unknown): ProjectDocumentAddInput {
  const input = parseBase(value, "project document add");
  const section = PROJECT_DOCUMENT_SECTIONS.find((name) => name === input.section);
  if (section === undefined) invalid("project document section");
  return { channelId: requireString(input.channelId, "channelId", INPUT_LIMITS.identifier), section };
}

export function parseProjectDocumentInput(value: unknown): ProjectDocumentInput {
  const input = parseBase(value, "project document");
  return {
    channelId: requireString(input.channelId, "channelId", INPUT_LIMITS.identifier),
    path: requireString(input.path, "path", PATH_LIMIT),
  };
}
