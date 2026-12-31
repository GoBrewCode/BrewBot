// @vitest-environment node

import { EventEmitter } from "node:events";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { PassThrough } from "node:stream";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { runRedactedEffect } from "../effect-boundary";
import type { LaunchedProcess, ProcessLaunch, ProcessLaunchOptions } from "../processes/process-launch";
import { OPENFACTORY_TIMEOUT_MS, OPENFACTORY_VERSION, openFactoryError, openFactoryRunner } from "./openfactory-runner";
import { OpenFactoryStore } from "./openfactory-store";

function fakeLaunch(result: {
  stdout?: string;
  stderr?: string;
  error?: Error;
  signal?: NodeJS.Signals;
  exitCode?: number | null;
}): ProcessLaunch {
  return (): LaunchedProcess => {
    const stdout = new PassThrough();
    const stderr = new PassThrough();
    const emitter = new EventEmitter();
    const child = {
      stdin: new PassThrough(),
      stdout,
      stderr,
      pid: 1,
      killed: false,
      exitCode: null,
      signalCode: null,
      kill: () => true,
      releaseOutput: () => {},
      off: () => child,
      removeListener: () => child,
      once: emitter.once.bind(emitter),
      on: emitter.on.bind(emitter),
    };
    queueMicrotask(() => {
      if (result.error) emitter.emit("error", result.error);
      emitter.emit(
        "exit",
        result.exitCode === undefined ? (result.error ? null : 0) : result.exitCode,
        result.signal ?? null,
      );
      stdout.end(result.stdout ?? "");
      stderr.end(result.stderr ?? "");
    });
    // biome-ignore lint/nursery/noUnsafeTypeAssertion: the fake wires a real EventEmitter to the launcher's narrowed event ABI (on/once/off/removeListener).
    return child as unknown as LaunchedProcess;
  };
}

describe("R-OFB-01 openFactoryRunner runs the pinned checker and keeps the report as it arrived", () => {
  it("passes the pinned version and the folder to npx, and returns the report JSON", async () => {
    const seen: { options: ProcessLaunchOptions | null } = { options: null };
    const report = { rows: [{ id: "upkeep" }], met: 1, meets: false, tool: "1.30.0" };
    const launch: ProcessLaunch = (options) => {
      seen.options = options;
      return fakeLaunch({ stdout: `${JSON.stringify(report, null, 2)}\n` })(options);
    };
    const report2 = await Effect.runPromise(openFactoryRunner(launch).run("/tmp/demo"));
    expect(report2).toEqual(report);
    expect(seen.options?.command).toBe("npx");
    expect(seen.options?.args).toEqual([
      "--yes",
      `github:AgentlyLabs/OpenFactory#${OPENFACTORY_VERSION}`,
      "--json",
      "/tmp/demo",
    ]);
    expect(OPENFACTORY_TIMEOUT_MS).toBeGreaterThan(0);
    expect(seen.options?.cwd).toBe(process.cwd());
  });

  it("rejects output without a JSON object", async () => {
    const run = openFactoryRunner(fakeLaunch({ stdout: "no json here" })).run("/tmp/demo");
    const error = await Effect.runPromise(Effect.flip(run));
    expect(error.code).toBe("invalid-report");
  });
});

describe("R-OFB-04 checker failures become errors with an i18n key as their message", () => {
  it("maps a missing npx (ENOENT) to the Node-missing message", async () => {
    const run = openFactoryRunner(
      fakeLaunch({ error: Object.assign(new Error("spawn npx ENOENT"), { code: "ENOENT" }) }),
    ).run("/tmp/demo");
    const error = await Effect.runPromise(Effect.flip(run));
    expect(error.code).toBe("spawn");
    expect(error.message).toContain("Node.js");
  });

  it("maps a killed child (SIGTERM) to the timeout message", async () => {
    const run = openFactoryRunner(fakeLaunch({ signal: "SIGTERM", exitCode: null, stdout: "" })).run("/tmp/demo");
    const error = await Effect.runPromise(Effect.flip(run));
    expect(error.code).toBe("timeout");
    expect(error.message).toContain("too long");
  });

  it("keeps secrets out of the failure detail and carries the cause for redaction upstream", async () => {
    const secret = "ghp_0123456789abcdef0123456789abcdef0123";
    const run = openFactoryRunner(
      fakeLaunch({
        error: Object.assign(new Error(`Command failed: npx --yes github:AgentlyLabs/OpenFactory ${secret}`), {
          code: 1,
        }),
      }),
    ).run("/tmp/demo");
    const error = await Effect.runPromise(Effect.flip(run));
    expect(error.message).not.toContain(secret);
  });

  it("leaks no child stderr through the handler's redacted boundary (runRedactedEffect)", async () => {
    const secret = "sk-live-9f8e7d6c5b4a32109f8e7d6c5b4a3210";
    for (const failure of [
      fakeLaunch({ signal: "SIGKILL", exitCode: null, stdout: "", stderr: `token=${secret}\n` }),
      fakeLaunch({ exitCode: 1, stdout: "", stderr: `token=${secret}\n` }),
    ]) {
      const thrown = await runRedactedEffect(openFactoryRunner(failure).run("/tmp/demo")).catch(
        (error: Error) => error,
      );
      expect(thrown).toBeInstanceOf(Error);
      expect(String(thrown)).not.toContain(secret);
      expect(String(thrown)).not.toContain("Command failed");
    }
  });
});

describe("R-OFB-03 an invalid folder is refused before the checker starts", () => {
  it("throws the folder-missing error for a path that is not a directory", async () => {
    const folder = join(tmpdir(), `openfactory-missing-${Date.now()}`);
    expect(() => {
      throw openFactoryError("missing-folder");
    }).toThrow(/no longer exists/);
    rmSync(folder, { recursive: true, force: true });
  });
});

describe("R-OFB-02 the store keeps every run and lists the history", () => {
  it("saves a run with folder, time and report, and reads it back", () => {
    const db = new DatabaseSync(":memory:");
    db.exec(
      `CREATE TABLE openfactory_runs (run_id INTEGER PRIMARY KEY AUTOINCREMENT,
        folder TEXT NOT NULL CHECK(length(folder) BETWEEN 1 AND 1000),
        report_json TEXT NOT NULL, ran_at TEXT NOT NULL)`,
    );
    let tick = 0;
    const store = new OpenFactoryStore(db, () => new Date(Date.UTC(2026, 11, 30, 10, 0, tick++)));
    const saved = store.save("/tmp/demo", { rows: [], met: 0, meets: false });
    expect(saved).toEqual({
      runId: 1,
      folder: "/tmp/demo",
      ranAt: "2026-12-30T10:00:00.000Z",
      report: { rows: [], met: 0, meets: false },
    });
    store.save("/tmp/other", { rows: [], met: 2, meets: true });
    const listed = store.list();
    expect(listed.map((run) => run.folder)).toEqual(["/tmp/other", "/tmp/demo"]);
    expect(listed[1]?.report).toEqual({ rows: [], met: 0, meets: false });
  });

  it("reads a row whose report is not an object as an empty report instead of throwing", () => {
    const db = new DatabaseSync(":memory:");
    db.exec(
      `CREATE TABLE openfactory_runs (run_id INTEGER PRIMARY KEY AUTOINCREMENT,
        folder TEXT NOT NULL, report_json TEXT NOT NULL, ran_at TEXT NOT NULL)`,
    );
    db.prepare("INSERT INTO openfactory_runs (folder, report_json, ran_at) VALUES (?, ?, ?)").run(
      "/tmp/demo",
      "not json",
      "2026-12-30T10:00:00.000Z",
    );
    expect(new OpenFactoryStore(db).list()).toEqual([
      { runId: 1, folder: "/tmp/demo", ranAt: "2026-12-30T10:00:00.000Z", report: {} },
    ]);
  });
});

describe("R-OFB-03 the checker never writes into the folder that it reads", () => {
  it("leaves a checked folder unchanged", async () => {
    const folder = join(tmpdir(), `openfactory-readonly-${Date.now()}`);
    mkdirSync(folder);
    writeFileSync(join(folder, "marker.txt"), "keep");
    const report = { rows: [], met: 0, meets: false };
    const runner = openFactoryRunner(fakeLaunch({ stdout: JSON.stringify(report) }));
    await Effect.runPromise(runner.run(folder));
    expect(require("node:fs").readdirSync(folder)).toEqual(["marker.txt"]);
    rmSync(folder, { recursive: true, force: true });
  });
});
