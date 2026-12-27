import { execFile, spawn } from "node:child_process";
import { mkdir, readdir, realpath, rm } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { promisify } from "node:util";
import { Effect, Schema } from "effect";
import type { App } from "electron";
import { causeHelpers } from "../../backend/effect-boundary";
import { UpdateOperationFailure } from "./update-service";

class BundleReplaceFailed extends Schema.TaggedError<BundleReplaceFailed>()("BundleReplaceFailed", {
  cause: Schema.Defect(),
}) {}

const { io } = causeHelpers(BundleReplaceFailed);
const runTool = promisify(execFile);
const TOOL_TIMEOUT_MS = 180_000;

// Next to the application, so that each move is a rename on one volume.
function updateFolder(bundlePath: string): string {
  return join(dirname(bundlePath), `.${basename(bundlePath)}.update`);
}

const unpackedApp = (bundlePath: string) => join(updateFolder(bundlePath), "new");

async function plistValue(bundlePath: string, key: string): Promise<string> {
  const plist = join(bundlePath, "Contents", "Info.plist");
  const { stdout } = await runTool("/usr/bin/plutil", ["-extract", key, "raw", "-o", "-", plist], {
    timeout: TOOL_TIMEOUT_MS,
  });
  return stdout.trim();
}

async function checkSignature(bundlePath: string, runningBundle: string): Promise<void> {
  const { stdout, stderr } = await runTool("/usr/bin/codesign", ["-d", "-r-", runningBundle], {
    timeout: TOOL_TIMEOUT_MS,
  });
  const requirement = /^#?\s*designated => (.+)$/mu.exec(`${stdout}\n${stderr}`)?.[1]?.trim();
  // An application without a certificate names only its own exact build here, which no update can match.
  const signer = requirement && !requirement.startsWith("cdhash ") ? ["-R", `=${requirement}`] : [];
  await runTool("/usr/bin/codesign", ["--verify", "--deep", "--strict", ...signer, bundlePath], {
    timeout: TOOL_TIMEOUT_MS,
  });
}

export const unpackMacUpdate = Effect.fn("unpackMacUpdate")(function* (options: {
  bundlePath: string;
  zipPath: string;
  version: string;
}) {
  yield* io(async () => {
    const bundlePath = await realpath(options.bundlePath);
    const folder = updateFolder(bundlePath);
    await rm(folder, { recursive: true, force: true });
    await mkdir(folder);
    try {
      const target = unpackedApp(bundlePath);
      await runTool("/usr/bin/ditto", ["-xk", options.zipPath, target], { timeout: TOOL_TIMEOUT_MS });
      const apps = (await readdir(target)).filter((name) => name.endsWith(".app"));
      const [name] = apps;
      if (name === undefined || apps.length !== 1) throw new Error("The update does not hold one application.");
      const unpacked = join(target, name);
      for (const [key, expected] of [
        ["CFBundleIdentifier", await plistValue(bundlePath, "CFBundleIdentifier")],
        ["CFBundleShortVersionString", options.version],
      ] as const) {
        const found = await plistValue(unpacked, key);
        if (found !== expected) throw new Error(`The update has ${key} ${found}, not ${expected}.`);
      }
      await checkSignature(unpacked, bundlePath);
    } catch (cause) {
      await rm(folder, { recursive: true, force: true });
      throw cause;
    }
  });
});

// The old application goes only after the new one is in place and macOS opened it.
const REPLACE_SCRIPT = `
pid=$1; app=$2; folder=$3; shift 3
new=$(/usr/bin/find "$folder/new" -maxdepth 1 -name '*.app' | /usr/bin/head -n 1)
tries=0
while /bin/kill -0 "$pid" 2>/dev/null; do
  tries=$((tries + 1))
  if [ "$tries" -gt 600 ]; then /bin/rm -rf "$folder"; exit 1; fi
  /bin/sleep 0.2
done
/bin/mv "$app" "$folder/old" || { /bin/rm -rf "$folder"; /usr/bin/open "$app" --args "$@"; exit 1; }
if /bin/mv "$new" "$app" && /usr/bin/open "$app" --args "$@"; then
  /bin/rm -rf "$folder"
  exit 0
fi
[ -e "$app" ] && /bin/mv "$app" "$folder/failed"
/bin/mv "$folder/old" "$app" && /bin/rm -rf "$folder"
/usr/bin/open "$app" --args "$@"
exit 1
`;

export const replaceMacBundleAfterExit = Effect.fn("replaceMacBundleAfterExit")(function* (options: {
  bundlePath: string;
  pid: number;
  args: readonly string[];
}) {
  return yield* io(async () => {
    const bundlePath = await realpath(options.bundlePath);
    const child = spawn(
      "/bin/sh",
      [
        "-c",
        REPLACE_SCRIPT,
        "brewbot-update",
        String(options.pid),
        bundlePath,
        updateFolder(bundlePath),
        ...options.args,
      ],
      { cwd: "/", detached: true, stdio: "ignore" },
    );
    await new Promise<void>((resolve, reject) => {
      child.once("spawn", resolve);
      child.once("error", reject);
    });
    child.unref();
    return child;
  });
});

export function macUpdateInstall(app: Pick<App, "getPath" | "quit">) {
  const appBundlePath = join(app.getPath("exe"), "..", "..", "..");
  const toUpdateFailure = Effect.mapError(({ cause }: BundleReplaceFailed) => new UpdateOperationFailure({ cause }));
  return {
    appBundlePath,
    stageInstall: ({ file, version }: { file: string | null; version: string }) =>
      file === null
        ? Effect.fail(new UpdateOperationFailure({ cause: new Error("The updater gave no downloaded file.") }))
        : unpackMacUpdate({ bundlePath: appBundlePath, zipPath: file, version }).pipe(toUpdateFailure),
    replaceApplication: () =>
      replaceMacBundleAfterExit({ bundlePath: appBundlePath, pid: process.pid, args: process.argv.slice(1) }).pipe(
        toUpdateFailure,
        Effect.andThen(Effect.sync(() => app.quit())),
      ),
  };
}
