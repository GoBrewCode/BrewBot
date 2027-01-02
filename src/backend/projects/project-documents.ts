import { createHash } from "node:crypto";
import { closeSync, existsSync, lstatSync, openSync, readdirSync, readSync } from "node:fs";
import { lstat, mkdir, readFile, realpath, rm, stat, writeFile } from "node:fs/promises";
import { basename, isAbsolute, join } from "node:path";
import { sourceText } from "@brewbot/i18n/source";
import { isPathInside } from "../storage/path-containment";
import { skipped } from "../workspace-import/workspace-import";

export const DOCUMENT_SECTIONS = ["docs", "plans", "map"] as const;
export type DocumentSection = (typeof DOCUMENT_SECTIONS)[number];
export const DOCUMENT_BYTES_LIMIT = 1024 * 1024;
const LIST_LIMIT = 5000;
const INDEX_FILES = 40;
const INDEX_CHARACTERS = 4000;
const LINE_LIMIT = 100;

export interface ProjectDocument {
  path: string;
  size: number;
}

export interface DocumentIndex {
  folder: string;
  files: { path: string; firstLine: string }[];
  more: number;
}

function fail(message: string): never {
  throw new Error(message);
}

/** One folder per project channel. The channel id is hashed, so it is always a safe folder name. */
export function documentsFolderOf(base: string, channelId: string): string {
  return join(base, createHash("sha256").update(channelId).digest("hex"));
}

/** Makes a name safe to use as one folder name. */
export function documentFolderName(name: string): string {
  return name.replace(/[^\w.-]/gu, "_").replace(/^\.+/u, "_");
}

function safeParts(path: string): string[] {
  if (path === "" || isAbsolute(path) || path.includes("\0")) fail(sourceText("error.projects.documentPath"));
  const parts = path.split("/");
  for (const part of parts) {
    if (part === "" || part === "." || part === ".." || skipped(part)) fail(sourceText("error.projects.documentPath"));
  }
  return parts;
}

/** Walks the files of one folder. Links and excluded names are left out. */
function walk(folder: string, prefix: string, found: ProjectDocument[]): void {
  if (found.length >= LIST_LIMIT || !existsSync(folder)) return;
  for (const name of readdirSync(folder).sort()) {
    if (skipped(name) || found.length >= LIST_LIMIT) continue;
    const path = join(folder, name);
    const entry = lstatSync(path);
    const relativePath = prefix === "" ? name : `${prefix}/${name}`;
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) walk(path, relativePath, found);
    else if (entry.isFile()) found.push({ path: relativePath, size: entry.size });
  }
}

function firstLine(path: string): string {
  const fd = openSync(path, "r");
  try {
    const buffer = Buffer.alloc(512);
    const count = readSync(fd, buffer, 0, buffer.length, 0);
    const line = buffer
      .subarray(0, count)
      .toString("utf8")
      .split("\n")
      .map((text) => text.trim())
      .find((text) => text !== "");
    return line === undefined ? "" : Array.from(line).slice(0, LINE_LIMIT).join("");
  } finally {
    closeSync(fd);
  }
}

export function createProjectDocuments(deps: {
  base: string;
  hasProject(channelId: string): boolean;
  trash(path: string): Promise<void>;
}) {
  const folderOf = (channelId: string): string => {
    if (!deps.hasProject(channelId)) fail(sourceText("error.projects.projectMissing"));
    return documentsFolderOf(deps.base, channelId);
  };

  async function pathInside(folder: string, path: string): Promise<string> {
    const parts = safeParts(path);
    let current = folder;
    for (const part of parts) {
      current = join(current, part);
      const entry = await lstat(current).catch(() => null);
      if (entry === null) fail(sourceText("error.projects.documentMissing"));
      if (entry.isSymbolicLink()) fail(sourceText("error.projects.documentPath"));
    }
    const real = await realpath(current);
    if (!isPathInside(await realpath(folder), real)) fail(sourceText("error.projects.documentPath"));
    return current;
  }

  async function listed(folder: string): Promise<ProjectDocument[]> {
    const found: ProjectDocument[] = [];
    walk(folder, "", found);
    return found;
  }

  return {
    /** The folder the threads read. It exists only after the first document. */
    folderOf,

    async list(channelId: string): Promise<ProjectDocument[]> {
      return listed(folderOf(channelId));
    },

    async add(channelId: string, section: DocumentSection, picked: readonly string[]): Promise<ProjectDocument[]> {
      const folder = folderOf(channelId);
      if (!DOCUMENT_SECTIONS.some((known) => known === section)) fail(sourceText("error.projects.documentSection"));
      const copies: { target: string; data: Buffer }[] = [];
      for (const source of picked) {
        const name = basename(source);
        if (skipped(name) || name === "" || name === "." || name === "..")
          fail(sourceText("error.projects.documentExcluded"));
        const entry = await lstat(source).catch(() => null);
        if (entry === null || entry.isSymbolicLink() || !entry.isFile())
          fail(sourceText("error.projects.documentNotFile"));
        if (entry.size > DOCUMENT_BYTES_LIMIT) fail(sourceText("error.projects.documentTooLarge"));
        const target = join(folder, section, name);
        if (existsSync(target)) fail(sourceText("error.projects.documentExists"));
        copies.push({ target, data: await readFile(source) });
      }
      const written: string[] = [];
      try {
        for (const copy of copies) {
          await mkdir(join(copy.target, ".."), { recursive: true });
          await writeFile(copy.target, copy.data, { flag: "wx" });
          written.push(copy.target);
        }
      } catch (error) {
        for (const path of written) await rm(path, { force: true });
        throw error;
      }
      return listed(folder);
    },

    /** The absolute path of one document, checked to be a file inside the folder. The caller opens it. */
    async open(channelId: string, path: string): Promise<string> {
      const folder = folderOf(channelId);
      const target = await pathInside(folder, path);
      const entry = await stat(target);
      if (!entry.isFile()) fail(sourceText("error.projects.documentNotFile"));
      return target;
    },

    async remove(channelId: string, path: string): Promise<ProjectDocument[]> {
      const folder = folderOf(channelId);
      const target = await pathInside(folder, path);
      const entry = await lstat(target);
      if (!entry.isFile()) fail(sourceText("error.projects.documentNotFile"));
      await deps.trash(target);
      return listed(folder);
    },

    async removeAll(channelId: string): Promise<void> {
      await rm(documentsFolderOf(deps.base, channelId), { recursive: true, force: true });
    },
  };
}

export type ProjectDocuments = ReturnType<typeof createProjectDocuments>;

/** What the threads of a project see: up to 40 files, the first line of each, within a total length. */
export function documentIndexOf(base: string, channelId: string): DocumentIndex | null {
  const folder = documentsFolderOf(base, channelId);
  const found: ProjectDocument[] = [];
  walk(folder, "", found);
  const files = found.filter((file) => file.size <= DOCUMENT_BYTES_LIMIT).sort((a, b) => a.path.localeCompare(b.path));
  if (files.length === 0) return null;
  const listed: DocumentIndex["files"] = [];
  let used = 0;
  for (const file of files) {
    const line = firstLine(join(folder, file.path));
    const cost = file.path.length + line.length;
    if (listed.length >= INDEX_FILES || used + cost > INDEX_CHARACTERS) break;
    listed.push({ path: file.path, firstLine: line });
    used += cost;
  }
  return { folder, files: listed, more: files.length - listed.length };
}
