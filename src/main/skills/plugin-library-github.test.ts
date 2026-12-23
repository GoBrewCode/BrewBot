import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Effect, Result } from "effect";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { githubRepositoryClient } from "./github-skill-source";
import { PluginLibrary } from "./plugin-library";

const SHA = "a".repeat(40);
const NEXT_SHA = "b".repeat(40);
const SKILL = "---\nname: demo-skill\ndescription: Demo skill.\n---\n\n# Demo skill\n";

interface FakeRepo {
  refs: Record<string, string>;
  files: Record<string, string>;
  modes?: Record<string, string>;
  sizes?: Record<string, number>;
  truncated?: boolean;
  rateLimited?: boolean;
}

let base: string;
let builtIn: string;
let root: string;
let requests: string[];

beforeEach(async () => {
  base = await mkdtemp(join(tmpdir(), "plugin-github-"));
  builtIn = join(base, "built-in");
  root = join(base, "library");
  await mkdir(join(builtIn, "skills", "built-in"), { recursive: true });
  await writeFile(join(builtIn, "skills", "built-in", "SKILL.md"), "---\nname: built-in\ndescription: x\n---\n");
  await writeFile(join(builtIn, "plugin.json"), JSON.stringify({ name: "Built in", version: "1.0.0" }));
  requests = [];
});

afterEach(async () => {
  await rm(base, { recursive: true, force: true });
});

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

function fakeGithub(repo: FakeRepo) {
  const fetchImpl = async (url: string) => {
    requests.push(url);
    const parsed = new URL(url);
    if (repo.rateLimited) return new Response("{}", { status: 403, headers: { "x-ratelimit-remaining": "0" } });
    if (parsed.hostname === "api.github.com") {
      const commit = /^\/repos\/[^/]+\/[^/]+\/commits\/(.+)$/u.exec(parsed.pathname);
      if (commit) {
        const sha = repo.refs[decodeURIComponent(commit[1] ?? "")];
        return sha
          ? json({ sha, commit: { committer: { date: "2026-12-20T00:00:00Z" } } })
          : new Response("{}", { status: 404 });
      }
      if (/^\/repos\/[^/]+\/[^/]+\/git\/trees\//u.test(parsed.pathname))
        return json({
          truncated: repo.truncated === true,
          tree: Object.entries(repo.files).map(([path, text]) => ({
            path,
            type: "blob",
            size: repo.sizes?.[path] ?? Buffer.byteLength(text),
            mode: repo.modes?.[path] ?? "100644",
          })),
        });
    }
    if (parsed.hostname === "raw.githubusercontent.com") {
      const path = parsed.pathname.split("/").slice(4).map(decodeURIComponent).join("/");
      const text = repo.files[path];
      return text === undefined ? new Response("", { status: 404 }) : new Response(text);
    }
    return new Response("", { status: 500 });
  };
  return fetchImpl;
}

function library(repo: FakeRepo): PluginLibrary {
  return new PluginLibrary(root, builtIn, githubRepositoryClient(fakeGithub(repo)));
}

const plugin = (name: string, version = "0.1.0") => JSON.stringify({ name, version, description: "From GitHub." });

const basicRepo = (): FakeRepo => ({
  refs: { HEAD: SHA, main: SHA },
  files: { "plugin.json": plugin("Repo pack"), "skills/demo/SKILL.md": SKILL },
});

const run = <A>(effect: Effect.Effect<A, unknown>) => Effect.runPromise(effect);
const outcome = <A>(effect: Effect.Effect<A, unknown>) => Effect.runPromise(Effect.result(effect));
const messageOf = (result: Result.Result<unknown, unknown>): string => {
  if (!Result.isFailure(result)) return "";
  const { failure } = result;
  return typeof failure === "object" && failure !== null && "cause" in failure && failure.cause instanceof Error
    ? failure.cause.message
    : "";
};

describe("R-SW-02 plugin from GitHub", () => {
  it("R-SW-02 previews a repository root link, adds it and keeps the link and commit", async () => {
    const lib = library(basicRepo());
    const preview = await run(lib.previewGithub("https://github.com/acme/demo-plugins"));
    expect(preview).toMatchObject({
      name: "Repo pack",
      version: "0.1.0",
      sourcePath: "https://github.com/acme/demo-plugins",
    });
    expect(preview.skills.map((skill) => [skill.slug, skill.problem])).toEqual([["demo-skill", null]]);

    const added = await run(lib.add({ draftId: preview.draftId, skillPaths: ["skills/demo"] }));
    expect(added).toMatchObject({ sourcePath: null, githubUrl: "https://github.com/acme/demo-plugins" });
    const record = JSON.parse(await readFile(join(root, added.id, "plugin.json"), "utf8"));
    expect(record.github).toEqual({ url: "https://github.com/acme/demo-plugins", commit: SHA });
  });

  it("R-SW-02 reads a subfolder under a ref with .git and no scheme, and the manifest in .claude-plugin", async () => {
    const lib = library({
      refs: { main: SHA, "release/2": NEXT_SHA },
      files: {
        "plugins/demo/.claude-plugin/plugin.json": plugin("Nested pack"),
        "plugins/demo/skills/demo/SKILL.md": SKILL,
      },
    });
    const preview = await run(lib.previewGithub("github.com/acme/demo-plugins.git/tree/main/plugins/demo"));
    expect(preview).toMatchObject({
      name: "Nested pack",
      sourcePath: "https://github.com/acme/demo-plugins/tree/main/plugins/demo",
    });
    expect(preview.skills.map((skill) => skill.path)).toEqual(["skills/demo"]);
    expect(requests.some((url) => url.includes(`/git/trees/${SHA}`))).toBe(true);
  });

  it("R-SW-02 resolves a ref with a slash before the folder", async () => {
    const lib = library({
      refs: { "release/2": NEXT_SHA },
      files: { "plugin.json": plugin("Release pack"), "skills/demo/SKILL.md": SKILL },
    });
    const preview = await run(lib.previewGithub("https://github.com/acme/demo-plugins/tree/release/2"));
    expect(preview.sourcePath).toBe("https://github.com/acme/demo-plugins/tree/release/2");
    expect(requests.some((url) => url.includes(`/git/trees/${NEXT_SHA}`))).toBe(true);
  });

  it("R-SW-02 names a plugin without a manifest after its folder, or after the repository", async () => {
    const lib = library({ refs: { HEAD: SHA, main: SHA }, files: { "skills/demo/SKILL.md": SKILL } });
    const root = await run(lib.previewGithub("https://github.com/acme/demo-plugins"));
    const folder = await run(lib.previewGithub("https://github.com/acme/demo-plugins/tree/main/skills/demo"));
    expect([root.name, folder.name]).toEqual(["demo-plugins", "demo"]);
  });

  it("R-SW-02 fetches only from api.github.com and raw.githubusercontent.com", async () => {
    await run(library(basicRepo()).previewGithub("https://github.com/acme/demo-plugins"));
    const hosts = new Set(requests.map((url) => new URL(url).hostname));
    expect([...hosts].sort()).toEqual(["api.github.com", "raw.githubusercontent.com"]);
  });

  it("R-SW-02 refuses a link that is not a repository or folder, and a blob link", async () => {
    const lib = library(basicRepo());
    for (const link of [
      "https://example.com/acme/demo",
      "https://github.com/acme",
      "https://github.com/acme/demo/blob/main/SKILL.md",
    ]) {
      expect(messageOf(await outcome(lib.previewGithub(link)))).toMatch(/GitHub/u);
    }
    expect(requests).toEqual([]);
  });

  it("R-SW-02 reports a missing repository or ref as not found", async () => {
    const message = messageOf(
      await outcome(library(basicRepo()).previewGithub("https://github.com/acme/missing/tree/nope/x")),
    );
    expect(message).toMatch(/acme\/missing/u);
  });

  it("R-SW-02 reports a rate limit from GitHub", async () => {
    const repo = { ...basicRepo(), rateLimited: true };
    expect(messageOf(await outcome(library(repo).previewGithub("https://github.com/acme/demo-plugins")))).toMatch(
      /limit/iu,
    );
  });

  it("R-SW-02 refuses a path that leaves the folder", async () => {
    const lib = library({ ...basicRepo(), files: { ...basicRepo().files, "skills/../../escape.txt": "x" } });
    expect(messageOf(await outcome(lib.previewGithub("https://github.com/acme/demo-plugins")))).toMatch(/unsafe/iu);
  });

  it("R-SW-02 refuses a symbolic link in the plugin", async () => {
    const lib = library({
      ...basicRepo(),
      modes: { "skills/demo/link": "120000" },
      files: { ...basicRepo().files, "skills/demo/link": "x" },
    });
    expect(messageOf(await outcome(lib.previewGithub("https://github.com/acme/demo-plugins")))).toMatch(/symbolic/iu);
  });

  it("R-SW-02 refuses a plugin over the size limit before it downloads any file", async () => {
    const lib = library({ ...basicRepo(), sizes: { "skills/demo/SKILL.md": 21 * 1024 * 1024 } });
    expect(messageOf(await outcome(lib.previewGithub("https://github.com/acme/demo-plugins")))).toMatch(
      /too large|MB/iu,
    );
    expect(requests.some((url) => url.includes("raw.githubusercontent.com"))).toBe(false);
  });

  it("R-SW-02 refuses a plugin with more files than the limit", async () => {
    const files: Record<string, string> = { ...basicRepo().files };
    for (let index = 0; index < 500; index += 1) files[`assets/${index}.txt`] = "x";
    const lib = library({ ...basicRepo(), files });
    expect(messageOf(await outcome(lib.previewGithub("https://github.com/acme/demo-plugins")))).toMatch(/at most 500/u);
  });

  it("R-SW-02 refuses a repository whose file list was truncated by GitHub", async () => {
    const lib = library({ ...basicRepo(), truncated: true });
    expect(messageOf(await outcome(lib.previewGithub("https://github.com/acme/demo-plugins")))).toMatch(/too large/iu);
  });

  it("R-SW-02 removes the staging folder after a preview, success or failure", async () => {
    const lib = library(basicRepo());
    await run(lib.previewGithub("https://github.com/acme/demo-plugins"));
    await outcome(library({ ...basicRepo(), rateLimited: true }).previewGithub("https://github.com/acme/demo-plugins"));
    const staged = await readdir(join(root, ".staging")).catch(() => []);
    expect(staged).toEqual([]);
  });

  it("R-SW-02 refuses to add the same GitHub link twice", async () => {
    const lib = library(basicRepo());
    const first = await run(lib.previewGithub("https://github.com/acme/demo-plugins"));
    await run(lib.add({ draftId: first.draftId, skillPaths: ["skills/demo"] }));
    const second = await run(lib.previewGithub("https://github.com/acme/demo-plugins"));
    expect(messageOf(await outcome(lib.add({ draftId: second.draftId, skillPaths: ["skills/demo"] })))).toMatch(
      /already/iu,
    );
  });

  it("R-SW-02 update re-fetches the link, moves the commit and bumps the revision", async () => {
    const repo = basicRepo();
    const lib = library(repo);
    const preview = await run(lib.previewGithub("https://github.com/acme/demo-plugins"));
    const added = await run(lib.add({ draftId: preview.draftId, skillPaths: ["skills/demo"] }));

    repo.refs.HEAD = NEXT_SHA;
    repo.refs.main = NEXT_SHA;
    repo.files["plugin.json"] = plugin("Repo pack", "0.2.0");
    const updated = await run(lib.update(added.id));
    expect(updated).toMatchObject({ version: "0.2.0", revision: 2, githubUrl: "https://github.com/acme/demo-plugins" });
    const record = JSON.parse(await readFile(join(root, added.id, "plugin.json"), "utf8"));
    expect(record.github).toEqual({ url: "https://github.com/acme/demo-plugins", commit: NEXT_SHA });
  });

  it("R-SW-02 update keeps the last revision when GitHub is unreachable", async () => {
    const repo = basicRepo();
    const lib = library(repo);
    const preview = await run(lib.previewGithub("https://github.com/acme/demo-plugins"));
    const added = await run(lib.add({ draftId: preview.draftId, skillPaths: ["skills/demo"] }));
    repo.rateLimited = true;
    expect(Result.isFailure(await outcome(lib.update(added.id)))).toBe(true);
    expect(await run(lib.get(added.id))).toMatchObject({
      revision: 1,
      githubUrl: "https://github.com/acme/demo-plugins",
    });
  });

  it("R-SW-02 reads a record from before GitHub plugins as a folder plugin", async () => {
    const lib = library(basicRepo());
    const preview = await run(lib.previewGithub("https://github.com/acme/demo-plugins"));
    const added = await run(lib.add({ draftId: preview.draftId, skillPaths: ["skills/demo"] }));
    const path = join(root, added.id, "plugin.json");
    const record = JSON.parse(await readFile(path, "utf8"));
    delete record.github;
    await writeFile(path, JSON.stringify(record));
    expect(await run(lib.get(added.id))).toMatchObject({ githubUrl: null, sourcePath: null });
  });
});
