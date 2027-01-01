import { chmodSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const PUSH_HOOK = [
  "#!/bin/sh",
  "echo 'BrewBot blocks git push from a project task. Ask the person to push.' >&2",
  "exit 1",
  "",
].join("\n");
const BLOCKED_COMMAND = ["#!/bin/sh", "exit 1", ""].join("\n");
const BLOCKED_PUSH_URL = "blocked-by-brewbot://";

export function prepareProjectGitGuard(hooksDirectory: string, inherited: NodeJS.ProcessEnv): Record<string, string> {
  mkdirSync(hooksDirectory, { recursive: true, mode: 0o700 });
  const hook = join(hooksDirectory, "pre-push");
  const blocked = join(hooksDirectory, "blocked-command");
  writeFileSync(hook, PUSH_HOOK, { mode: 0o755 });
  writeFileSync(blocked, BLOCKED_COMMAND, { mode: 0o755 });
  chmodSync(hook, 0o755);
  chmodSync(blocked, 0o755);
  const inheritedCount = Number(inherited.GIT_CONFIG_COUNT ?? 0);
  const count = Number.isSafeInteger(inheritedCount) && inheritedCount >= 0 ? inheritedCount : 0;
  const pairs: Array<[string, string]> = [];
  for (let index = 0; index < count; index += 1) {
    const key = inherited[`GIT_CONFIG_KEY_${index}`];
    const value = inherited[`GIT_CONFIG_VALUE_${index}`];
    if (key !== undefined && value !== undefined) pairs.push([key, value]);
  }
  pairs.push(
    [`url.${BLOCKED_PUSH_URL}.pushInsteadOf`, ""],
    ["credential.helper", ""],
    ["core.hooksPath", hooksDirectory],
  );
  const environment: Record<string, string> = {
    GIT_CONFIG_COUNT: String(pairs.length),
    GIT_TERMINAL_PROMPT: "0",
    GIT_ASKPASS: blocked,
    GIT_SSH_COMMAND: blocked,
  };
  pairs.forEach(([key, value], index) => {
    environment[`GIT_CONFIG_KEY_${index}`] = key;
    environment[`GIT_CONFIG_VALUE_${index}`] = value;
  });
  return environment;
}

export function projectSecretPaths(home: string): string[] {
  return [".ssh", ".git-credentials", join(".config", "gh"), ".netrc"].map((path) => join(home, path));
}
