import { createHash, randomUUID } from "node:crypto";
import type { Stats } from "node:fs";
import { lstat, mkdir, readdir, readFile, realpath, rename, rm, stat, writeFile } from "node:fs/promises";
import { basename, isAbsolute, join, relative, sep } from "node:path";
import {
  type AddPluginInput,
  BUILT_IN_SLPC_PLUGIN_ID,
  type MarketplaceSkillDetail,
  type PluginPreview,
  type PluginPreviewSkill,
  type PluginSummary,
  type PluginUnsupportedPart,
  type PluginUpdatePreview,
  pluginSkillId,
} from "@brewbot/contracts/ipc";
import { type DynamicRecord, isDynamicRecord, isNumber, isString } from "@brewbot/contracts/runtime-values";
import { sourceText } from "@brewbot/i18n/source";
import { createBrewBotLogger } from "@brewbot/logging";
import { Effect, Result, Schema, Semaphore } from "effect";
import { causeHelpers } from "../../backend/effect-boundary";
import { githubRepositoryClient } from "./github-skill-source";
import { withQuotedFrontmatter } from "./local-skill-library";
import { MANAGED_SKILL_SLUGS } from "./managed-skill-service";
import { fetchGithubPlugin, type GithubPluginOrigin } from "./plugin-github-source";
import {
  archiveDirectory,
  inspectArchive,
  MAX_BYTES,
  normalizedFiles,
  readSkillArchive,
  SKILL_FRONTMATTER,
} from "./skill-package";

const logger = createBrewBotLogger("plugin-library");

const DRAFT_LIFETIME_MS = 30 * 60 * 1000;
const MAX_DEPTH = 4;
const SKIPPED_FOLDERS: ReadonlySet<string> = new Set(["archive", "node_modules", ".git"]);
const MANIFEST_PATHS = ["plugin.json", join(".claude-plugin", "plugin.json")];
const PLUGIN_RECORD = "plugin.json";
const PLUGIN_ID = /^plugin-[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/u;
const SKILL_SLUG = /^[a-z0-9][a-z0-9-]{0,127}$/u;
const REVISION_FOLDER = /^[1-9]\d*$/u;
const STAGING_FOLDER = ".staging";
const NAME_LIMIT = 80;
const VERSION_LIMIT = 32;
const DESCRIPTION_LIMIT = 1_000;
const SCRIPT_FILE = /\.(?:sh|py|js|ts|rb|ps1)$/iu;
const UNSUPPORTED_MANIFEST_KEYS = {
  hooks: "hook",
  commands: "command",
  agents: "agent",
  mcpServers: "mcp",
} as const satisfies Record<string, PluginUnsupportedPart>;
const STANDARD_PARTS: readonly (readonly [string, PluginUnsupportedPart])[] = [
  ["hooks", "hook"],
  ["commands", "command"],
  ["agents", "agent"],
  [".mcp.json", "mcp"],
];

interface Manifest {
  name: string;
  version: string;
  description: string;
}

interface StoredSkill {
  path: string;
  slug: string;
  name: string;
  description: string;
}

interface Listed {
  files: string[];
  scripts: string[];
}

interface Packaged extends StoredSkill, Listed {
  bytes: Uint8Array;
  problem: null;
}

interface Broken extends StoredSkill, Listed {
  bytes: null;
  problem: string;
}

type ScannedSkill = Packaged | Broken;

interface ScannedFolder {
  root: string;
  manifest: Manifest;
  skills: ScannedSkill[];
  unsupported: PluginUnsupportedPart[];
}

type UpdatePreview = Omit<PluginUpdatePreview, "groups" | "bots">;

interface StoredPlugin extends Manifest {
  id: string;
  revision: number;
  builtIn: boolean;
  sourcePath: string | null;
  github: GithubPluginOrigin | null;
  contentHash: string;
  excluded: string[];
  skills: StoredSkill[];
  updatedAt: string;
}

interface Draft {
  folder: ScannedFolder;
  createdAt: number;
  github: GithubPluginOrigin | null;
  pluginId: string | null;
}

export class PluginLibraryFailure extends Schema.TaggedError<PluginLibraryFailure>()("PluginLibraryFailure", {
  cause: Schema.Defect(),
}) {}

export class PluginLibrary {
  readonly #writes = Semaphore.makeUnsafe(1);
  readonly #drafts = new Map<string, Draft>();
  #builtInReady = false;

  constructor(
    readonly root: string,
    private readonly builtInRoot: string,
    private readonly github = githubRepositoryClient((url, init) => fetch(url, init)),
  ) {}

  list(): Effect.Effect<PluginSummary[], PluginLibraryFailure> {
    return Effect.gen({ self: this }, function* () {
      yield* this.ensureBuiltIn();
      const plugins = yield* readAll(this.root);
      return plugins
        .map(summaryOf)
        .sort((a, b) => Number(b.builtIn) - Number(a.builtIn) || a.name.localeCompare(b.name));
    });
  }

  get(pluginId: string): Effect.Effect<PluginSummary, PluginLibraryFailure> {
    return Effect.gen({ self: this }, function* () {
      yield* this.ensureBuiltIn();
      return summaryOf(yield* this.require(pluginId));
    });
  }

  preview(folder: string): Effect.Effect<PluginPreview, PluginLibraryFailure> {
    return Effect.gen({ self: this }, function* () {
      this.expireDrafts();
      return this.draftPreview(yield* scanFolder(folder), null);
    });
  }

  previewGithub(link: string): Effect.Effect<PluginPreview, PluginLibraryFailure> {
    return Effect.gen({ self: this }, function* () {
      this.expireDrafts();
      const { folder, github } = yield* this.scanGithub(link);
      return this.draftPreview(folder, github);
    });
  }

  private draftPreview(scanned: ScannedFolder, github: GithubPluginOrigin | null): PluginPreview {
    const draftId = randomUUID();
    this.#drafts.set(draftId, { folder: scanned, createdAt: Date.now(), github, pluginId: null });
    return {
      draftId,
      name: scanned.manifest.name,
      version: scanned.manifest.version,
      description: scanned.manifest.description,
      sourcePath: github?.url ?? scanned.root,
      skills: scanned.skills.map(previewSkill),
      unsupported: scanned.unsupported,
    };
  }

  add(input: AddPluginInput): Effect.Effect<PluginSummary, PluginLibraryFailure> {
    return this.serialize(
      Effect.gen({ self: this }, function* () {
        this.expireDrafts();
        const draft = this.#drafts.get(input.draftId);
        if (!draft || draft.pluginId !== null) return yield* failure(sourceText("error.skill.pluginDraftExpired"));
        const picked = new Set(input.skillPaths);
        if (picked.size === 0) return yield* failure(sourceText("error.skill.pluginNoneSelected"));
        const chosen: Packaged[] = [];
        for (const path of picked) {
          const skill = draft.folder.skills.find((item) => item.path === path);
          if (!skill) return yield* failure(sourceText("error.skill.pluginSkillUnknown"));
          if (!isPackaged(skill)) return yield* failure(sourceText("error.skill.pluginSkillBroken"));
          chosen.push(skill);
        }
        const sourcePath = draft.github ? null : draft.folder.root;
        const existing = yield* readAll(this.root);
        if (
          existing.some((plugin) =>
            draft.github ? plugin.github?.url === draft.github.url : plugin.sourcePath === sourcePath,
          )
        )
          return yield* failure(sourceText("error.skill.pluginAlreadyAdded"));
        const { manifest } = draft.folder;
        const record: StoredPlugin = {
          id: `plugin-${randomUUID()}`,
          ...manifest,
          revision: 1,
          builtIn: false,
          sourcePath,
          github: draft.github,
          contentHash: contentHash(manifest, chosen),
          excluded: draft.folder.skills
            .filter((skill) => isPackaged(skill) && !picked.has(skill.path))
            .map((skill) => skill.path),
          skills: chosen.map(storedSkill),
          updatedAt: new Date().toISOString(),
        };
        yield* publish(this.root, record, chosen);
        this.#drafts.delete(input.draftId);
        return summaryOf(record);
      }),
    );
  }

  update(pluginId: string): Effect.Effect<PluginSummary, PluginLibraryFailure> {
    return Effect.gen({ self: this }, function* () {
      const preview = yield* this.previewUpdate(pluginId);
      if (preview.draftId === null) return summaryOf(yield* this.require(pluginId));
      return yield* this.confirmUpdate(preview.draftId);
    });
  }

  previewUpdate(pluginId: string): Effect.Effect<UpdatePreview, PluginLibraryFailure> {
    return Effect.gen({ self: this }, function* () {
      this.expireDrafts();
      const current = yield* this.require(pluginId);
      const source = current.github
        ? yield* this.scanGithub(current.github.url)
        : current.sourcePath !== null && !current.builtIn
          ? { folder: yield* scanFolder(current.sourcePath), github: null }
          : null;
      if (!source) return yield* failure(sourceText("error.skill.pluginBuiltIn"));
      const { folder, github } = source;
      const plan = yield* planUpdate(current, folder, github);
      const base = {
        pluginId,
        name: folder.manifest.name,
        version: current.version,
        nextVersion: folder.manifest.version,
        commit: current.github?.commit ?? null,
        nextCommit: (github ?? current.github)?.commit ?? null,
        sourcePath: github?.url ?? folder.root,
        unsupported: folder.unsupported,
      };
      if (!plan.next) return { ...base, draftId: null, added: [], removed: [], changed: [], scripts: [] };
      const previous = new Map(current.skills.map((skill) => [skill.slug, skill]));
      const changed: string[] = [];
      const scripts: string[] = [];
      for (const skill of plan.chosen) {
        const known = previous.has(skill.slug);
        const before = known ? yield* previousBundle(this.root, current, skill.slug) : null;
        if (known && (before === null || !Buffer.from(before).equals(Buffer.from(skill.bytes))))
          changed.push(skill.slug);
        for (const path of yield* libSync(() => scriptDelta(before, skill))) scripts.push(`${skill.slug}/${path}`);
      }
      const nextSlugs = new Set(plan.chosen.map((skill) => skill.slug));
      const added = [...nextSlugs].filter((slug) => !previous.has(slug));
      const removed = current.skills.map((skill) => skill.slug).filter((slug) => !nextSlugs.has(slug));
      const draftId = randomUUID();
      this.#drafts.set(draftId, { folder, createdAt: Date.now(), github, pluginId });
      return { ...base, draftId, added, removed, changed, scripts };
    });
  }

  confirmUpdate(draftId: string): Effect.Effect<PluginSummary, PluginLibraryFailure> {
    return this.serialize(
      Effect.gen({ self: this }, function* () {
        this.expireDrafts();
        const draft = this.#drafts.get(draftId);
        if (!draft || draft.pluginId === null) return yield* failure(sourceText("error.skill.pluginDraftExpired"));
        this.#drafts.delete(draftId);
        const current = yield* this.require(draft.pluginId);
        const plan = yield* planUpdate(current, draft.folder, draft.github);
        if (!plan.next) return summaryOf(current);
        yield* publish(this.root, plan.next, plan.chosen);
        return summaryOf(plan.next);
      }),
    );
  }

  remove(pluginId: string): Effect.Effect<void, PluginLibraryFailure> {
    return this.serialize(
      Effect.gen({ self: this }, function* () {
        const current = yield* this.require(pluginId);
        if (current.builtIn) return yield* failure(sourceText("error.skill.pluginBuiltIn"));
        yield* libIO(() => rm(join(this.root, current.id), { recursive: true, force: true }));
      }),
    );
  }

  bundle(
    pluginId: string,
    slug: string,
  ): Effect.Effect<{ detail: MarketplaceSkillDetail; bytes: Uint8Array }, PluginLibraryFailure> {
    return Effect.gen({ self: this }, function* () {
      yield* this.ensureBuiltIn();
      const record = yield* this.require(pluginId);
      const skill = record.skills.find((item) => item.slug === slug);
      if (!skill) return yield* failure(sourceText("error.skill.notFound"));
      const path = join(this.root, record.id, String(record.revision), `${skill.slug}.zip`);
      const bytes = new Uint8Array(yield* libIO(() => readFile(path)));
      const info = yield* libSync(() => inspectArchive(bytes));
      const files = yield* libSync(() => normalizedFiles(bytes));
      const text = new TextDecoder().decode(files["SKILL.md"] ?? new Uint8Array());
      const detail: MarketplaceSkillDetail = {
        id: pluginSkillId(record.id, skill.slug),
        slug: skill.slug,
        name: info.name,
        description: info.description,
        category: "other",
        creatorName: record.name,
        version: record.revision,
        versionId: String(record.revision),
        installs: 0,
        featured: false,
        iconUrl: null,
        updatedAt: record.updatedAt,
        bundleSha256: createHash("sha256").update(bytes).digest("hex"),
        files: info.files,
        instructions: text.slice(SKILL_FRONTMATTER.exec(text)?.[0].length ?? 0).trim(),
      };
      return { detail, bytes };
    });
  }

  private require(pluginId: string): Effect.Effect<StoredPlugin, PluginLibraryFailure> {
    return Effect.gen({ self: this }, function* () {
      if (!isPluginId(pluginId)) return yield* failure(sourceText("error.skill.pluginIdInvalid"));
      const record = yield* readRecord(this.root, pluginId);
      if (!record) return yield* failure(sourceText("error.skill.pluginNotFound"));
      return record;
    });
  }

  private ensureBuiltIn(): Effect.Effect<void, PluginLibraryFailure> {
    return this.#writes.withPermit(
      Effect.uninterruptible(
        Effect.gen({ self: this }, function* () {
          if (this.#builtInReady) return;
          const folder = yield* scanFolder(this.builtInRoot);
          const packages = folder.skills.filter(isPackaged);
          if (packages.length !== folder.skills.length)
            return yield* failure(sourceText("error.skill.pluginNoUsableSkill"));
          const hash = contentHash(folder.manifest, packages);
          const current = yield* Effect.map(Effect.result(readRecord(this.root, BUILT_IN_SLPC_PLUGIN_ID)), (result) =>
            Result.isSuccess(result) ? result.success : null,
          );
          if (current?.contentHash !== hash)
            yield* publish(
              this.root,
              {
                id: BUILT_IN_SLPC_PLUGIN_ID,
                ...folder.manifest,
                revision: (current?.revision ?? 0) + 1,
                builtIn: true,
                sourcePath: null,
                github: null,
                contentHash: hash,
                excluded: [],
                skills: packages.map(storedSkill),
                updatedAt: new Date().toISOString(),
              },
              packages,
            );
          this.#builtInReady = true;
        }),
      ),
    );
  }

  private scanGithub(
    url: string,
  ): Effect.Effect<{ folder: ScannedFolder; github: GithubPluginOrigin }, PluginLibraryFailure> {
    return Effect.gen({ self: this }, function* () {
      const staging = join(this.root, STAGING_FOLDER, randomUUID());
      return yield* Effect.gen({ self: this }, function* () {
        yield* libIO(() => mkdir(staging, { recursive: true, mode: 0o700 }));
        const fetched = yield* Effect.mapError(fetchGithubPlugin(this.github, url, staging), (cause) =>
          failure(messageOf(cause.cause)),
        );
        return { folder: yield* scanFolder(fetched.folder), github: fetched.origin };
      }).pipe(Effect.ensuring(libIO(() => rm(staging, { recursive: true, force: true })).pipe(Effect.ignore)));
    });
  }

  private expireDrafts(): void {
    const now = Date.now();
    for (const [id, draft] of this.#drafts) if (now - draft.createdAt > DRAFT_LIFETIME_MS) this.#drafts.delete(id);
  }

  private serialize<A>(operation: Effect.Effect<A, PluginLibraryFailure>): Effect.Effect<A, PluginLibraryFailure> {
    return this.#writes.withPermit(Effect.uninterruptible(operation));
  }
}

function planUpdate(
  current: StoredPlugin,
  folder: ScannedFolder,
  github: GithubPluginOrigin | null,
): Effect.Effect<{ chosen: Packaged[]; next: StoredPlugin | null }, PluginLibraryFailure> {
  return Effect.gen(function* () {
    const excluded = new Set(current.excluded);
    const chosen = folder.skills.filter(isPackaged).filter((skill) => !excluded.has(skill.path));
    if (chosen.length === 0) return yield* failure(sourceText("error.skill.pluginNoUsableSkill"));
    const hash = contentHash(folder.manifest, chosen);
    if (hash === current.contentHash) return { chosen, next: null };
    const present = new Set(folder.skills.map((skill) => skill.path));
    const next: StoredPlugin = {
      ...current,
      ...folder.manifest,
      revision: current.revision + 1,
      github: github ?? current.github,
      contentHash: hash,
      excluded: current.excluded.filter((path) => present.has(path)),
      skills: chosen.map(storedSkill),
      updatedAt: new Date().toISOString(),
    };
    return { chosen, next };
  });
}

function previousBundle(root: string, record: StoredPlugin, slug: string): Effect.Effect<Uint8Array | null> {
  return Effect.map(
    Effect.result(libIO(() => readFile(join(root, record.id, String(record.revision), `${slug}.zip`)))),
    (result) => (Result.isSuccess(result) ? new Uint8Array(result.success) : null),
  );
}

function readFiles(bytes: Uint8Array | null): Record<string, Uint8Array> | null {
  if (bytes === null) return null;
  try {
    return readSkillArchive(bytes).files;
  } catch {
    return null;
  }
}

function scriptDelta(before: Uint8Array | null, skill: Packaged): string[] {
  const previous = readFiles(before);
  const current = readSkillArchive(skill.bytes).files;
  return skill.scripts.filter((path) => {
    const old = previous?.[path];
    return old === undefined || !Buffer.from(old).equals(Buffer.from(current[path] ?? new Uint8Array()));
  });
}

function fileInfo(bytes: Uint8Array): Listed {
  const { files, executable } = readSkillArchive(bytes);
  const names = Object.keys(files).sort();
  return { files: names, scripts: names.filter((name) => executable.has(name) || SCRIPT_FILE.test(name)) };
}

function failure(message: string): PluginLibraryFailure {
  return new PluginLibraryFailure({ cause: new Error(message) });
}

function messageOf(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

function isPluginId(id: string): boolean {
  return id === BUILT_IN_SLPC_PLUGIN_ID || PLUGIN_ID.test(id);
}

function isPackaged(skill: ScannedSkill): skill is Packaged {
  return skill.problem === null;
}

function storedSkill(skill: StoredSkill): StoredSkill {
  return { path: skill.path, slug: skill.slug, name: skill.name, description: skill.description };
}

function previewSkill(skill: ScannedSkill): PluginPreviewSkill {
  return { ...storedSkill(skill), problem: skill.problem, files: skill.files, scripts: skill.scripts };
}

function summaryOf(record: StoredPlugin): PluginSummary {
  return {
    id: record.id,
    name: record.name,
    version: record.version,
    description: record.description,
    revision: record.revision,
    builtIn: record.builtIn,
    sourcePath: record.sourcePath,
    githubUrl: record.github?.url ?? null,
    skills: record.skills.map(({ slug, name, description }) => ({ slug, name, description })),
    updatedAt: record.updatedAt,
  };
}

function contentHash(manifest: Manifest, skills: Packaged[]): string {
  return createHash("sha256")
    .update(
      JSON.stringify({
        manifest,
        skills: skills.map((skill) => ({
          path: skill.path,
          slug: skill.slug,
          name: skill.name,
          description: skill.description,
          sha256: createHash("sha256").update(skill.bytes).digest("hex"),
        })),
      }),
    )
    .digest("hex");
}

const scanFolder = Effect.fn("PluginLibrary.scanFolder")(function* (folder: string) {
  if (!isAbsolute(folder)) return yield* failure(sourceText("error.skill.localSourceNotFolder"));
  const root = yield* Effect.mapError(
    libIO(() => realpath(folder)),
    () => failure(sourceText("error.skill.pluginFolderGone")),
  );
  if (!(yield* libIO(() => stat(root))).isDirectory())
    return yield* failure(sourceText("error.skill.localSourceNotFolder"));
  const { manifest, declared } = yield* readManifest(root);
  const found = yield* visit(root, root, 0);
  const unsupported = [...new Set([...declared, ...(yield* standardParts(root))])];
  if (found.length === 0 && unsupported.length === 0) return yield* failure(sourceText("error.skill.pluginNoSkills"));
  return { root, manifest, skills: checkSkills(found), unsupported };
});

function visit(root: string, directory: string, depth: number): Effect.Effect<ScannedSkill[], PluginLibraryFailure> {
  return Effect.gen(function* () {
    const skillFile = yield* optionalStat(join(directory, "SKILL.md"));
    if (skillFile?.isSymbolicLink()) return [broken(root, directory, sourceText("error.skill.pathSymlink"))];
    if (skillFile?.isFile()) return [yield* packageSkill(root, directory)];
    if (depth >= MAX_DEPTH) return [];
    const entries = (yield* libIO(() => readdir(directory, { withFileTypes: true }))).sort((a, b) =>
      a.name.localeCompare(b.name),
    );
    const found: ScannedSkill[] = [];
    for (const entry of entries) {
      if (SKIPPED_FOLDERS.has(entry.name)) continue;
      const path = join(directory, entry.name);
      if (entry.isDirectory()) found.push(...(yield* visit(root, path, depth + 1)));
      else if (entry.isSymbolicLink() && (yield* isLinkedFolder(path)))
        found.push(broken(root, path, sourceText("error.skill.pathSymlink")));
    }
    return found;
  });
}

function packageSkill(root: string, directory: string): Effect.Effect<ScannedSkill, PluginLibraryFailure> {
  return Effect.gen(function* () {
    const archived = yield* Effect.result(archiveDirectory(directory));
    if (Result.isFailure(archived)) return broken(root, directory, messageOf(archived.failure.cause));
    const inspected = yield* Effect.result(
      Effect.try({
        try: () => {
          const bytes = withQuotedFrontmatter(archived.success);
          return { bytes, info: inspectArchive(bytes), ...fileInfo(bytes) };
        },
        catch: (cause) => cause,
      }),
    );
    if (Result.isFailure(inspected)) return broken(root, directory, messageOf(inspected.failure));
    const { bytes, info, files, scripts } = inspected.success;
    const skill = {
      path: relativePath(root, directory),
      slug: info.slug,
      name: info.name,
      description: info.description,
    };
    if (MANAGED_SKILL_SLUGS.has(info.slug))
      return {
        ...skill,
        bytes: null,
        problem: sourceText("error.skill.pluginSkillManaged", { slug: info.slug }),
        files,
        scripts,
      };
    return { ...skill, bytes, problem: null, files, scripts };
  });
}

function checkSkills(found: ScannedSkill[]): ScannedSkill[] {
  const slugs = new Set<string>();
  let total = 0;
  return found.map((skill) => {
    if (skill.problem !== null) return skill;
    if (slugs.has(skill.slug))
      return {
        ...skill,
        bytes: null,
        problem: sourceText("error.skill.pluginSkillDuplicate", { slug: skill.slug }),
      };
    if (total + skill.bytes.byteLength > MAX_BYTES)
      return { ...skill, bytes: null, problem: sourceText("error.skill.pluginTooLarge") };
    slugs.add(skill.slug);
    total += skill.bytes.byteLength;
    return skill;
  });
}

function broken(root: string, path: string, problem: string): Broken {
  const name = basename(path);
  return {
    path: relativePath(root, path),
    slug: name,
    name,
    description: "",
    bytes: null,
    problem,
    files: [],
    scripts: [],
  };
}

function relativePath(root: string, path: string): string {
  return relative(root, path).split(sep).join("/") || ".";
}

function readManifest(
  root: string,
): Effect.Effect<{ manifest: Manifest; declared: PluginUnsupportedPart[] }, PluginLibraryFailure> {
  return Effect.gen(function* () {
    for (const manifestPath of MANIFEST_PATHS) {
      const path = join(root, manifestPath);
      const stats = yield* optionalStat(path);
      if (stats?.isSymbolicLink()) return yield* failure(sourceText("error.skill.pathSymlink"));
      if (!stats?.isFile()) continue;
      const content = yield* libIO(() => readFile(path, "utf8"));
      const parsed = yield* Effect.try({
        try: (): unknown => JSON.parse(content),
        catch: () => failure(sourceText("error.skill.pluginManifestInvalid")),
      });
      if (!isDynamicRecord(parsed)) return yield* failure(sourceText("error.skill.pluginManifestInvalid"));
      return { manifest: manifestFrom(parsed, root), declared: declaredParts(parsed) };
    }
    return { manifest: manifestFrom({}, root), declared: [] };
  });
}

function declaredParts(value: DynamicRecord): PluginUnsupportedPart[] {
  return Object.entries(UNSUPPORTED_MANIFEST_KEYS).flatMap(([key, part]) =>
    value[key] === undefined || value[key] === null ? [] : [part],
  );
}

function standardParts(root: string): Effect.Effect<PluginUnsupportedPart[], PluginLibraryFailure> {
  return Effect.gen(function* () {
    const found: PluginUnsupportedPart[] = [];
    for (const [path, part] of STANDARD_PARTS) if ((yield* optionalStat(join(root, path))) !== null) found.push(part);
    return found;
  });
}

function manifestFrom(value: DynamicRecord, root: string): Manifest {
  return {
    name: textOr(value.name, basename(root)).slice(0, NAME_LIMIT),
    version: textOr(value.version, "0.0.0").slice(0, VERSION_LIMIT),
    description: textOr(value.description, "").slice(0, DESCRIPTION_LIMIT),
  };
}

function textOr(value: unknown, fallback: string): string {
  return isString(value) && value.trim() ? value.trim() : fallback;
}

function optionalStat(path: string): Effect.Effect<Stats | null, PluginLibraryFailure> {
  return Effect.gen(function* () {
    const result = yield* Effect.result(libIO(() => lstat(path)));
    if (Result.isSuccess(result)) return result.success;
    if (isMissing(result.failure.cause)) return null;
    return yield* result.failure;
  });
}

function isLinkedFolder(path: string): Effect.Effect<boolean, PluginLibraryFailure> {
  return Effect.gen(function* () {
    const target = yield* Effect.result(libIO(() => stat(path)));
    return Result.isSuccess(target) && target.success.isDirectory();
  });
}

function isMissing(cause: unknown): boolean {
  return isDynamicRecord(cause) && (cause.code === "ENOENT" || cause.code === "ENOTDIR");
}

function readRecord(root: string, id: string): Effect.Effect<StoredPlugin | null, PluginLibraryFailure> {
  return Effect.gen(function* () {
    const result = yield* Effect.result(libIO(() => readFile(join(root, id, PLUGIN_RECORD), "utf8")));
    if (Result.isFailure(result)) {
      if (isMissing(result.failure.cause)) return null;
      return yield* result.failure;
    }
    const record = parseRecord(result.success);
    if (!record || record.id !== id) return yield* failure(sourceText("error.skill.pluginRecordInvalid"));
    return record;
  });
}

function readAll(root: string): Effect.Effect<StoredPlugin[], PluginLibraryFailure> {
  return Effect.gen(function* () {
    yield* libIO(() => mkdir(root, { recursive: true, mode: 0o700 }));
    const entries = yield* libIO(() => readdir(root, { withFileTypes: true }));
    const ids = entries.filter((entry) => entry.isDirectory() && isPluginId(entry.name)).map((entry) => entry.name);
    const results = yield* Effect.forEach(ids, (id) => Effect.result(readRecord(root, id)), {
      concurrency: "unbounded",
    });
    const plugins: StoredPlugin[] = [];
    for (const [index, result] of results.entries()) {
      if (Result.isSuccess(result)) {
        if (result.success) plugins.push(result.success);
        continue;
      }
      logger.warn(`BrewBot skipped plugin ${ids[index] ?? ""}: its record could not be read.`);
    }
    return plugins;
  });
}

function publish(root: string, plugin: StoredPlugin, packages: Packaged[]): Effect.Effect<void, PluginLibraryFailure> {
  return Effect.gen(function* () {
    const directory = join(root, plugin.id);
    const target = join(directory, String(plugin.revision));
    yield* libIO(() => mkdir(directory, { recursive: true, mode: 0o700 }));
    yield* libIO(() => rm(target, { recursive: true, force: true }));
    yield* libIO(() => mkdir(target, { mode: 0o700 }));
    for (const skill of packages)
      yield* libIO(() => writeFile(join(target, `${skill.slug}.zip`), skill.bytes, { mode: 0o600, flag: "wx" }));
    const temporary = join(directory, `.plugin-${randomUUID()}.json`);
    yield* libIO(() => writeFile(temporary, JSON.stringify(plugin), { mode: 0o600, flag: "wx" }));
    yield* libIO(() => rename(temporary, join(directory, PLUGIN_RECORD)));
    yield* removeOldRevisions(directory, plugin.revision);
  });
}

function removeOldRevisions(directory: string, current: number): Effect.Effect<void> {
  return Effect.gen(function* () {
    for (const name of yield* libIO(() => readdir(directory)))
      if (REVISION_FOLDER.test(name) && name !== String(current))
        yield* libIO(() => rm(join(directory, name), { recursive: true, force: true }));
  }).pipe(Effect.ignore);
}

function parseRecord(text: string): StoredPlugin | null {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isDynamicRecord(value)) return null;
  const { id, name, version, description, revision, builtIn, sourcePath, contentHash, excluded, skills, updatedAt } =
    value;
  const github = value.github === undefined ? null : parseGithubOrigin(value.github);
  if (
    !isString(id) ||
    !isString(name) ||
    !isString(version) ||
    !isString(description) ||
    !isNumber(revision) ||
    !Number.isSafeInteger(revision) ||
    revision < 1 ||
    typeof builtIn !== "boolean" ||
    !(sourcePath === null || isString(sourcePath)) ||
    !isString(contentHash) ||
    !Array.isArray(excluded) ||
    !excluded.every(isString) ||
    !Array.isArray(skills) ||
    !skills.every(isStoredSkill) ||
    !isString(updatedAt) ||
    github === undefined
  )
    return null;
  return {
    id,
    name,
    version,
    description,
    revision,
    builtIn,
    sourcePath,
    github,
    contentHash,
    excluded,
    skills,
    updatedAt,
  };
}

function parseGithubOrigin(value: unknown): GithubPluginOrigin | null | undefined {
  if (value === null) return null;
  if (!isDynamicRecord(value) || !isString(value.url) || !isString(value.commit)) return undefined;
  return { url: value.url, commit: value.commit };
}

function isStoredSkill(value: unknown): value is StoredSkill {
  return (
    isDynamicRecord(value) &&
    isString(value.path) &&
    isString(value.slug) &&
    SKILL_SLUG.test(value.slug) &&
    isString(value.name) &&
    isString(value.description)
  );
}

const { io: libIO, sync: libSync } = causeHelpers(PluginLibraryFailure);
