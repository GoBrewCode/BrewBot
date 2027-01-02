import { createHash } from "node:crypto";
import { lstat, readFile, realpath, writeFile } from "node:fs/promises";
import { isAbsolute, resolve, sep } from "node:path";
import { INPUT_LIMITS } from "@brewbot/contracts/input-limits";
import type { ProjectFileEdit, ProjectFileText } from "@brewbot/contracts/ipc";
import { sourceText } from "@brewbot/i18n/source";

function fail(message: string): never {
  throw new Error(message);
}

const hashOf = (bytes: Buffer): string => createHash("sha256").update(bytes).digest("hex");

export async function pathInWorktree(worktreePath: string, path: string): Promise<string> {
  if (path.trim() === "" || isAbsolute(path)) fail(sourceText("error.projects.fileOutside"));
  const base = await realpath(worktreePath).catch(() => fail(sourceText("error.projects.reviewWorktreeMissing")));
  const target = await realpath(resolve(base, path)).catch(() => fail(sourceText("error.projects.fileMissing")));
  if (!target.startsWith(`${base}${sep}`)) fail(sourceText("error.projects.fileOutside"));
  return target;
}

async function editablePath(worktreePath: string, path: string): Promise<string> {
  const base = await realpath(worktreePath).catch(() => fail(sourceText("error.projects.reviewWorktreeMissing")));
  const target = await pathInWorktree(worktreePath, path);
  if (target !== resolve(base, path)) fail(sourceText("error.projects.fileLink"));
  const parts = target.slice(base.length).split(sep);
  if (parts.some((part) => part.toLowerCase() === ".git")) fail(sourceText("error.projects.fileOutside"));
  return target;
}

async function readEditable(target: string): Promise<{ bytes: Buffer; text: string }> {
  const info = await lstat(target);
  if (!info.isFile()) fail(sourceText("error.projects.fileNotText"));
  if (info.size > INPUT_LIMITS.projectFileText) fail(sourceText("error.projects.fileTooLarge"));
  const bytes = await readFile(target);
  if (bytes.includes(0)) fail(sourceText("error.projects.fileNotText"));
  try {
    return { bytes, text: new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes) };
  } catch {
    fail(sourceText("error.projects.fileNotText"));
  }
}

export async function readWorktreeText(worktreePath: string, path: string): Promise<ProjectFileText> {
  const { bytes, text } = await readEditable(await editablePath(worktreePath, path));
  return { text, hash: hashOf(bytes) };
}

export interface WrittenFiles {
  restore(): Promise<void>;
}

export async function writeWorktreeTexts(
  worktreePath: string,
  edits: readonly ProjectFileEdit[],
): Promise<WrittenFiles> {
  const planned: Array<{ target: string; before: Buffer; after: string }> = [];
  for (const edit of edits) {
    const target = await editablePath(worktreePath, edit.path);
    const { bytes } = await readEditable(target);
    if (hashOf(bytes) !== edit.hash) fail(sourceText("error.projects.fileChanged", { path: edit.path }));
    planned.push({ target, before: bytes, after: edit.text });
  }
  const restore = async () => {
    for (const { target, before } of planned) await writeFile(target, before);
  };
  try {
    for (const { target, after } of planned) await writeFile(target, after);
  } catch (error) {
    await restore();
    throw error;
  }
  return { restore };
}
