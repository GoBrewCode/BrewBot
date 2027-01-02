import { execFileSync, spawn, spawnSync } from "node:child_process";
import { lstat, readdir, readFile, realpath, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, join, parse, relative, resolve, sep } from "node:path";
import { type DynamicRecord, isDynamicRecord } from "@brewbot/contracts/runtime-values";
import { type ProjectGitCode, type ProjectGitError, projectGitError } from "./project-git-errors";

export const GIT_TIMEOUT_MS = 60_000;
export const NETWORK_TIMEOUT_MS = 120_000;
export const TEST_TIMEOUT_MS = 15 * 60_000;
export const GIT_MAX_BUFFER_BYTES = 32 * 1024 * 1024;
export const PATCH_READ_BYTES = 64 * 1024 * 1024;
export const PATCH_FILE_BYTES = 200 * 1024;
export const PATCH_TOTAL_BYTES = 5 * 1024 * 1024;
export const COMMIT_MESSAGE_MAX = 2000;
export const BOT_EMAIL = "brewbot@localhost";
export const EMPTY_TREE_ATTRIBUTES = "--attr-source=4b825dc642cb6eb9a060e54bf8d69288fbee4904";
export const CONFLICT_MARKER = /^(<{7}|={7}|>{7})(?: |$)/m;
export const PROGRAM_KEYS =
  "^(filter\\..+\\.(clean|smudge|process)|merge\\..+\\.driver|diff\\..+\\.(textconv|command))$";

let attrSourceSupport: boolean | null = null;

function probeAttrSource(): boolean {
  try {
    const out = execFileSync("git", [EMPTY_TREE_ATTRIBUTES, "version"], {
      encoding: "utf8",
      env: gitEnv(),
      stdio: ["ignore", "pipe", "pipe"],
      timeout: 15_000,
    });
    return out.startsWith("git version");
  } catch {
    return false;
  }
}

export function installedAttrSource(): boolean {
  attrSourceSupport ??= probeAttrSource();
  return attrSourceSupport;
}

const NAME = /^[A-Za-z0-9][A-Za-z0-9._/-]*$/;
const ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/;
const AUTHOR = /^[^<>\n\r\0]{1,60}$/;

export function safeAuthor(name: string): boolean {
  return AUTHOR.test(name.trim());
}

export function safeRef(name: string): boolean {
  return (
    NAME.test(name) &&
    !name.includes("..") &&
    !name.includes("//") &&
    !name.endsWith("/") &&
    !name.endsWith(".") &&
    !name.endsWith(".lock")
  );
}

export interface CommandTarget {
  readonly command: string;
  readonly args: readonly string[];
  readonly windowsVerbatimArguments: boolean;
}

export type ConfineTest = (target: CommandTarget, writableRoot: string) => CommandTarget | null;

export function shellTarget(command: string): CommandTarget {
  return process.platform === "win32"
    ? { command: "cmd.exe", args: ["/d", "/s", "/c", command], windowsVerbatimArguments: false }
    : { command: "sh", args: ["-c", command], windowsVerbatimArguments: false };
}

export function safeId(id: string): boolean {
  return ID.test(id);
}

export function slugify(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/, "");
  return slug === "" ? "task" : slug;
}

export function gitEnv(): Record<string, string | undefined> {
  const env: Record<string, string | undefined> = {
    ...process.env,
    GIT_TERMINAL_PROMPT: "0",
    GIT_OPTIONAL_LOCKS: "0",
    LC_ALL: "C",
    LANG: "C",
  };
  for (const key of ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_COMMON_DIR"]) delete env[key];
  return env;
}

export interface RunFailure {
  readonly stdout: string;
  readonly stderr: string;
  readonly signal: string;
}

export function failureOf(cause: unknown): RunFailure {
  const record: DynamicRecord = isDynamicRecord(cause) ? cause : {};
  const text = (value: unknown) => (typeof value === "string" ? value : "");
  return { stdout: text(record.stdout), stderr: text(record.stderr), signal: text(record.signal) };
}

const NETWORK =
  /could not resolve host|unable to access|failed to connect|connection (refused|timed out)|network is unreachable|could not read from remote|does not appear to be a git repository|operation timed out|name or service not known/i;

export function gitFailure(cause: unknown, code: ProjectGitCode = "failed"): ProjectGitError {
  const failure = failureOf(cause);
  if (failure.signal === "SIGTERM") return projectGitError("timeout");
  if (NETWORK.test(failure.stderr)) return projectGitError("network", [], failure.stderr);
  return projectGitError(code, [], failure.stderr || failure.stdout);
}

export function pushFailure(cause: unknown): ProjectGitError | "ahead" {
  const failure = failureOf(cause);
  if (failure.signal === "SIGTERM") return projectGitError("timeout");
  if (/GH006|protected branch/i.test(failure.stderr)) return projectGitError("protectedBranch");
  if (/fetch first|non-fast-forward/i.test(failure.stderr)) return "ahead";
  if (
    /pre-receive hook declined|remote rejected|denied|permission|authentication|could not read username|403|rejected/i.test(
      failure.stderr,
    )
  )
    return projectGitError("pushDenied", [], failure.stderr);
  if (NETWORK.test(failure.stderr)) return projectGitError("network", [], failure.stderr);
  return projectGitError("failed", [], failure.stderr);
}

export async function resolveFolder(folder: string, dataRoot: string): Promise<string> {
  const path = await realpath(folder);
  if (!(await stat(path)).isDirectory()) throw new Error("not a folder");
  const home = await realpath(homedir());
  const data = await realpath(dataRoot).catch(() => resolve(dataRoot));
  if (path === parse(path).root || path === home || path === data || path.startsWith(data + sep))
    throw new Error("folder refused");
  return path;
}

export interface DiffEntry {
  readonly path: string;
  readonly oldPath: string | null;
  readonly kind: "added" | "deleted" | "modified" | "renamed" | "copied";
  readonly added: number;
  readonly removed: number;
  readonly binary: boolean;
}

const KINDS: Readonly<Record<string, DiffEntry["kind"]>> = {
  A: "added",
  D: "deleted",
  R: "renamed",
  C: "copied",
};

export function parseDiffEntries(nameStatus: string, numstat: string): DiffEntry[] {
  const names = nameStatus.split("\0");
  const stats = numstat.split("\0");
  const entries: DiffEntry[] = [];
  let n = 0;
  let s = 0;
  while (n < names.length && names[n] !== "") {
    const status = names[n] ?? "";
    const rename = status.startsWith("R") || status.startsWith("C");
    const oldPath = rename ? (names[n + 1] ?? null) : null;
    const path = rename ? (names[n + 2] ?? "") : (names[n + 1] ?? "");
    n += rename ? 3 : 2;
    const [added = "0", removed = "0", inline = ""] = (stats[s] ?? "").split("\t");
    s += inline === "" ? 3 : 1;
    entries.push({
      path,
      oldPath,
      kind: KINDS[status.charAt(0)] ?? "modified",
      added: added === "-" ? 0 : Number(added),
      removed: removed === "-" ? 0 : Number(removed),
      binary: added === "-",
    });
  }
  return entries;
}

export const PERSON_EDIT_TRAILER = "BrewBot-Edited-By";
export const PERSON_EDIT = "person";

export interface CommitEntry {
  readonly sha: string;
  readonly title: string;
  readonly time: string;
  readonly added: number;
  readonly removed: number;
  readonly byPerson: boolean;
  readonly files: readonly string[];
}

export function parseCommits(log: string): CommitEntry[] {
  return log
    .split("\u001e")
    .slice(1)
    .map((record) => {
      const [header = "", ...lines] = record.split("\n");
      const [sha = "", title = "", time = "", editor = ""] = header.split("\u001f");
      const files: string[] = [];
      let added = 0;
      let removed = 0;
      for (const line of lines) {
        const match = /^(\d+|-)\t(\d+|-)\t(.+)$/.exec(line);
        if (!match) continue;
        files.push(match[3] ?? "");
        added += match[1] === "-" ? 0 : Number(match[1]);
        removed += match[2] === "-" ? 0 : Number(match[2]);
      }
      return { sha, title, time, added, removed, byPerson: editor === PERSON_EDIT, files };
    });
}

export async function linkedGitDir(path: string, common: string): Promise<boolean> {
  const file = join(path, ".git");
  const info = await lstat(file).catch(() => null);
  if (info === null || !info.isFile()) return false;
  const pointer = /^gitdir: (.+?)\s*$/m.exec(await readFile(file, "utf8"));
  if (pointer === null) return false;
  const admin = await realpath(resolve(path, pointer[1] ?? "")).catch(() => null);
  const registry = await realpath(join(common, "worktrees")).catch(() => null);
  if (admin === null || registry === null || dirname(admin) !== registry) return false;
  const back = await readFile(join(admin, "gitdir"), "utf8").catch(() => null);
  if (back === null) return false;
  const backReal = await realpath(resolve(admin, back.trim())).catch(() => null);
  return backReal !== null && backReal === (await realpath(file));
}

export const TEST_ENVIRONMENT = [
  "PATH",
  "HOME",
  "USER",
  "LOGNAME",
  "LANG",
  "LC_ALL",
  "TMPDIR",
  "SHELL",
  "TZ",
  "SystemRoot",
  "windir",
  "SystemDrive",
  "USERPROFILE",
  "USERNAME",
  "USERDOMAIN",
  "HOMEDRIVE",
  "HOMEPATH",
  "LOCALAPPDATA",
  "APPDATA",
  "ProgramData",
  "ALLUSERSPROFILE",
  "ProgramFiles",
  "ProgramFiles(x86)",
  "ProgramW6432",
  "TEMP",
  "TMP",
  "PATHEXT",
  "ComSpec",
] as const;

export function testEnvironment(source: NodeJS.ProcessEnv = process.env): Record<string, string> {
  const env: Record<string, string> = {};
  for (const name of TEST_ENVIRONMENT) {
    const value = source[name];
    if (value !== undefined) env[name] = value;
  }
  return env;
}

export async function ownedTaskPath(dataRoot: string, path: string): Promise<boolean> {
  const data = await realpath(dataRoot).catch(() => resolve(dataRoot));
  const info = await lstat(path).catch(() => null);
  if (info?.isSymbolicLink()) return false;
  const absolute = resolve(path);
  const target =
    info === null
      ? join(await realpath(dirname(absolute)).catch(() => dirname(absolute)), basename(absolute))
      : await realpath(path);
  const parts = relative(data, target).split(sep);
  return parts.length === 2 && safeId(parts[0] ?? "") && safeId(parts[1] ?? "");
}

export type TestOutcome =
  | { readonly status: "passed" }
  | { readonly status: "failed"; readonly output: string }
  | { readonly status: "timeout" }
  | { readonly status: "aborted" };

const OUTPUT_KEPT_CHARS = 1_000_000;

export function runTestCommand(
  cwd: string,
  target: CommandTarget,
  timeoutMs: number,
  env: Readonly<Record<string, string | undefined>> = process.env,
  signal?: AbortSignal,
): Promise<TestOutcome> {
  return new Promise((done) => {
    const windows = process.platform === "win32";
    const child = spawn(target.command, [...target.args], {
      cwd,
      env,
      windowsHide: true,
      windowsVerbatimArguments: target.windowsVerbatimArguments,
      detached: !windows,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let output = "";
    let timedOut = false;
    let settled = false;
    const finish = (outcome: TestOutcome) => {
      if (settled) return;
      settled = true;
      done(outcome);
    };
    const keep = (chunk: Buffer) => {
      output = (output + chunk.toString("utf8")).slice(-OUTPUT_KEPT_CHARS);
    };
    const killTree = () => {
      if (child.pid === undefined) return;
      if (windows) spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
      else
        try {
          process.kill(-child.pid, "SIGKILL");
        } catch {}
    };
    const timer = setTimeout(() => {
      timedOut = true;
      killTree();
    }, timeoutMs);
    const abort = () => {
      clearTimeout(timer);
      killTree();
      finish({ status: "aborted" });
    };
    if (signal?.aborted) abort();
    else signal?.addEventListener("abort", abort, { once: true });
    child.stdout.on("data", keep);
    child.stderr.on("data", keep);
    child.once("error", (error) => {
      clearTimeout(timer);
      finish({ status: "failed", output: error.message });
    });
    let exitCode: number | null = null;
    const report = () =>
      finish(timedOut ? { status: "timeout" } : exitCode === 0 ? { status: "passed" } : { status: "failed", output });
    child.once("exit", (code) => {
      exitCode = code;
      clearTimeout(timer);
      killTree();
      setTimeout(report, 500);
    });
    child.once("close", report);
  });
}

export async function dirSize(path: string): Promise<number> {
  let total = 0;
  for (const entry of await readdir(path, { withFileTypes: true })) {
    const full = join(path, entry.name);
    if (entry.isDirectory()) total += await dirSize(full);
    else if (entry.isFile()) total += (await lstat(full)).size;
  }
  return total;
}
