import { execFileSync, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { chmod, mkdir, mkdtemp, readdir, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { Effect } from "effect";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { replaceMacBundleAfterExit, unpackMacUpdate } from "./mac-bundle-replace";

let root: string;
beforeEach(async () => {
  root = await realpath(await mkdtemp(join(tmpdir(), "brewbot-replace-")));
});
afterEach(() => rm(root, { recursive: true, force: true }));

async function makeApp(folder: string, version: string, id = "app.brewbot.test-replace") {
  const app = join(folder, "Test.app");
  await mkdir(join(app, "Contents", "MacOS"), { recursive: true });
  const entries = { CFBundleIdentifier: id, CFBundleShortVersionString: version, CFBundleExecutable: "run" };
  const keys = Object.entries({ ...entries, CFBundlePackageType: "APPL", LSUIElement: "1" })
    .map(([key, value]) => `<key>${key}</key><string>${value}</string>`)
    .join("");
  await writeFile(join(app, "Contents", "Info.plist"), `<plist version="1.0"><dict>${keys}</dict></plist>`);
  const run = join(app, "Contents", "MacOS", "run");
  await writeFile(run, `#!/bin/sh\necho "${version} $@" > "${root}/opened"\n`);
  await chmod(run, 0o755);
  execFileSync("/usr/bin/codesign", ["-s", "-", app], { stdio: "ignore" });
  return app;
}

async function zipOf(app: string): Promise<string> {
  const zip = join(root, "update.zip");
  execFileSync("/usr/bin/ditto", ["-ck", "--keepParent", app, zip]);
  return zip;
}

describe.skipIf(process.platform !== "darwin")("the Mac application update", () => {
  it("replaces the application after it quits, opens the new one and leaves no old copy", async () => {
    const installed = join(root, "Applications");
    const bundlePath = await makeApp(installed, "1.0.0");
    const zipPath = await zipOf(await makeApp(join(root, "next"), "1.1.0"));
    await Effect.runPromise(unpackMacUpdate({ bundlePath, zipPath, version: "1.1.0" }));

    const running = spawn("/bin/sleep", ["30"]);
    if (running.pid === undefined) throw new Error("No process.");
    await Effect.runPromise(replaceMacBundleAfterExit({ bundlePath, pid: running.pid, args: ["--keep", "a b"] }));
    await sleep(500);
    expect(await readFile(join(bundlePath, "Contents", "Info.plist"), "utf8")).toContain("1.0.0");

    running.kill();
    await vi.waitFor(
      async () => expect(await readFile(join(root, "opened"), "utf8")).toBe("1.1.0 --keep a b\n"),
      20_000,
    );
    await vi.waitFor(async () => expect(await readdir(installed)).toEqual(["Test.app"]), 10_000);
  }, 40_000);

  it("keeps the old application when the new one does not go in place", async () => {
    const installed = join(root, "Applications");
    const bundlePath = await makeApp(installed, "1.0.0");
    await mkdir(join(installed, ".Test.app.update", "new"), { recursive: true });
    await Effect.runPromise(replaceMacBundleAfterExit({ bundlePath, pid: 999_999, args: [] }));
    await vi.waitFor(async () => expect(await readFile(join(root, "opened"), "utf8")).toBe("1.0.0 \n"), 20_000);
    expect(await readdir(installed)).toEqual(["Test.app"]);
  }, 40_000);

  it("refuses another application, another version and a changed bundle", async () => {
    const installed = join(root, "Applications");
    const bundlePath = await makeApp(installed, "1.0.0");
    const unpack = (zipPath: string, version: string) =>
      Effect.runPromise(Effect.flip(unpackMacUpdate({ bundlePath, zipPath, version })));
    expect(
      String((await unpack(await zipOf(await makeApp(join(root, "a"), "1.1.0", "other")), "1.1.0")).cause),
    ).toContain("CFBundleIdentifier");
    await rm(join(root, "update.zip"));
    const next = await makeApp(join(root, "b"), "1.1.0");
    expect(String((await unpack(await zipOf(next), "1.2.0")).cause)).toContain("CFBundleShortVersionString");
    await rm(join(root, "update.zip"));
    await writeFile(join(next, "Contents", "added"), "x");
    await unpack(await zipOf(next), "1.1.0");
    expect(existsSync(join(installed, ".Test.app.update"))).toBe(false);
  }, 40_000);
});
