import { mkdir, writeFile } from "node:fs/promises";
import { basename, dirname, join, resolve as resolvePath, sep } from "node:path";
import { sourceText } from "@brewbot/i18n/source";
import { Effect, Schema } from "effect";
import { causeHelpers } from "../../backend/effect-boundary";
import { filesIn, type GithubLink, type githubRepositoryClient, parseGithubLink } from "./github-skill-source";
import { isUnsafeArchivePath } from "./skill-package";

const PLUGIN_MAX_FILES = 500;
const PLUGIN_MAX_BYTES = 20 * 1024 * 1024;
const FETCH_CONCURRENCY = 8;

export interface GithubPluginOrigin {
  url: string;
  commit: string;
}

export class GithubPluginFailure extends Schema.TaggedError<GithubPluginFailure>()("GithubPluginFailure", {
  cause: Schema.Defect(),
}) {}

const { io } = causeHelpers(GithubPluginFailure);

function failure(message: string): GithubPluginFailure {
  return new GithubPluginFailure({ cause: new Error(message) });
}

function githubPluginUrl(link: GithubLink): string {
  const base = `https://github.com/${link.owner}/${link.repo}`;
  return link.kind === "repository" ? base : `${base}/tree/${link.rest.join("/")}`;
}

export function fetchGithubPlugin(
  client: ReturnType<typeof githubRepositoryClient>,
  text: string,
  staging: string,
): Effect.Effect<{ folder: string; origin: GithubPluginOrigin }, GithubPluginFailure> {
  return Effect.gen(function* () {
    const link = parseGithubLink(text);
    if (!link || link.kind === "blob") return yield* failure(sourceText("error.skill.githubLinkInvalid"));
    const resolved = yield* Effect.mapError(client.resolve(link), (cause) => failure(messageOf(cause)));
    const repository = { owner: link.owner, repo: link.repo, commit: resolved.sha };
    const listing = yield* Effect.mapError(client.tree(repository), (cause) => failure(messageOf(cause)));
    if (listing.truncated)
      return yield* failure(sourceText("error.skill.githubTooLarge", { repository: `${link.owner}/${link.repo}` }));
    const own = filesIn(listing.files, resolved.path);
    if (own.some((file) => file.link)) return yield* failure(sourceText("error.skill.symlinks"));
    if (own.length > PLUGIN_MAX_FILES)
      return yield* failure(sourceText("error.skill.tooManyFiles", { limit: PLUGIN_MAX_FILES }));
    if (own.reduce((total, file) => total + file.size, 0) > PLUGIN_MAX_BYTES)
      return yield* failure(sourceText("error.skill.expandedTooLarge"));
    for (const file of own) {
      const unsafe =
        isUnsafeArchivePath(file.path) || file.path.split("/").some((part) => part === "" || part === "..");
      if (unsafe) return yield* failure(sourceText("error.skill.unsafeFile", { name: file.path }));
    }
    const folder = join(staging, basename(resolved.path) || link.repo);
    let written = 0;
    yield* Effect.forEach(
      own,
      (file) =>
        Effect.gen(function* () {
          const target = resolvePath(folder, ...file.path.split("/"));
          if (!target.startsWith(`${resolvePath(folder)}${sep}`))
            return yield* failure(sourceText("error.skill.unsafeFile", { name: file.path }));
          const bytes = yield* Effect.mapError(
            client.raw(
              { owner: link.owner, repo: link.repo, commit: resolved.sha, path: resolved.path },
              resolved.path ? `${resolved.path}/${file.path}` : file.path,
            ),
            (cause) => failure(messageOf(cause)),
          );
          written += bytes.byteLength;
          if (written > PLUGIN_MAX_BYTES) return yield* failure(sourceText("error.skill.expandedTooLarge"));
          yield* io(() => mkdir(dirname(target), { recursive: true, mode: 0o700 }));
          yield* io(() => writeFile(target, bytes, { mode: 0o600, flag: "wx" }));
        }),
      { concurrency: FETCH_CONCURRENCY, discard: true },
    );
    return { folder, origin: { url: githubPluginUrl(link), commit: resolved.sha } };
  });
}

function messageOf(cause: unknown): string {
  if (typeof cause === "object" && cause !== null && "cause" in cause && cause.cause instanceof Error)
    return cause.cause.message;
  return cause instanceof Error ? cause.message : String(cause);
}
