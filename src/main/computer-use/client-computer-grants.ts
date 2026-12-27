import { lstat, realpath } from "node:fs/promises";
import path from "node:path";
import {
  CLIENT_COMPUTER_GRANT_LEVELS,
  type ClientComputerCommand,
  type ClientComputerGrant,
  type ClientComputerGrantLevel,
} from "@brewbot/contracts/team-protocol/client-computer-v1";

export type GrantedCommand = Extract<
  ClientComputerCommand,
  { kind: "run" } | { kind: "read_file" } | { kind: "write_file" } | { kind: "list_directory" }
>;

// Git runs programs that its own folder names (hooks, config), so an edit there is the same as a command.
const GIT_FOLDER = /^(?:\.git|git~\d+)[. ]*(?::.*)?$/iu;

async function realTarget(target: string): Promise<string | null> {
  const real = await realpath(target).catch(() => null);
  if (real !== null) return real;
  const link = await lstat(target).then(
    () => true,
    (cause: unknown) => !(cause instanceof Error && "code" in cause && cause.code === "ENOENT"),
  );
  const parent = path.dirname(target);
  if (link || parent === target) return null;
  const realParent = await realTarget(parent);
  return realParent === null ? null : path.join(realParent, path.basename(target));
}

function inside(folder: string, target: string): boolean {
  const relative = path.relative(folder, target);
  return relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}

async function covered(
  grants: readonly ClientComputerGrant[],
  needed: ClientComputerGrantLevel,
  target: string,
): Promise<string | null> {
  const real = await realTarget(target);
  if (real === null) return null;
  const git = needed === "edit" && real.split(/[\\/]/u).some((part) => GIT_FOLDER.test(part));
  const least = CLIENT_COMPUTER_GRANT_LEVELS.indexOf(git ? "run" : needed);
  for (const grant of grants) {
    if (CLIENT_COMPUTER_GRANT_LEVELS.indexOf(grant.level) < least) continue;
    const folder = await realpath(grant.path).catch(() => null);
    if (folder !== null && inside(folder, real)) return real;
  }
  return null;
}

/** The command with its real path when the grants cover it, else null. */
export async function grantedCommand(
  grants: readonly ClientComputerGrant[],
  command: ClientComputerCommand,
  resolve: (input: string) => string,
): Promise<GrantedCommand | null> {
  switch (command.kind) {
    case "run": {
      const cwd = command.cwd === null ? null : await covered(grants, "run", resolve(command.cwd));
      return cwd === null ? null : { ...command, cwd };
    }
    case "read_file":
    case "list_directory": {
      const real = await covered(grants, "read", resolve(command.path));
      return real === null ? null : { ...command, path: real };
    }
    case "write_file": {
      const real = await covered(grants, "edit", resolve(command.path));
      return real === null ? null : { ...command, path: real };
    }
    default:
      return null;
  }
}
