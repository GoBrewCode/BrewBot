// @vitest-environment node
// R-OFB-05 end-to-end: run the pinned OpenFactory checker on a sample folder through the same
// service and store that the IPC handler uses, and write the report JSON to .brewbot-build/.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { Effect } from "effect";
import { OPENFACTORY_VERSION, openFactoryRunner } from "../../../src/backend/openfactory/openfactory-runner";
import { OpenFactoryStore } from "../../../src/backend/openfactory/openfactory-store";
import type { LaunchedProcess, ProcessLaunch } from "../../../src/backend/processes/process-launch";

const out = resolve(import.meta.dirname, "../../../.brewbot-build/openfactory-e2e");

// The same spawn that the desktop process launcher does without its Windows helper host.
const launch: ProcessLaunch = ({ command, args, env, cwd }): LaunchedProcess =>
  spawn(command, [...args], { env, cwd, stdio: ["pipe", "pipe", "pipe"], windowsHide: true });

async function main(): Promise<void> {
  await rm(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  const sample = await mkdtemp(join(tmpdir(), "openfactory-e2e-sample-"));
  writeFileSync(join(sample, "README.md"), "# Sample\n\nA folder for the OpenFactory end-to-end run.\n");

  const db = new DatabaseSync(join(out, "runs.db"));
  db.exec(
    `CREATE TABLE IF NOT EXISTS openfactory_runs (run_id INTEGER PRIMARY KEY AUTOINCREMENT,
      folder TEXT NOT NULL CHECK(length(folder) BETWEEN 1 AND 1000),
      report_json TEXT NOT NULL, ran_at TEXT NOT NULL)`,
  );
  const store = new OpenFactoryStore(db);

  // The checker reads the folder read-only: record the files before and after.
  const before = readdirSync(sample);
  const saved = await Effect.runPromise(
    Effect.gen(function* () {
      const report = yield* openFactoryRunner(launch).run(sample);
      return yield* Effect.sync(() => store.save(sample, report));
    }),
  );
  const after = readdirSync(sample);
  assert.deepEqual(after, before, "the checker wrote into the folder that it read");

  assert.equal(saved.folder, sample);
  assert.ok(saved.runId >= 1);
  const report = saved.report;
  assert.ok(Array.isArray(report.rows), "the report has rows");
  assert.ok(typeof report.met === "number" && typeof report.onWord === "number", "the report has counts");
  assert.equal(report.tool, "1.30.0", `the report comes from the pinned ${OPENFACTORY_VERSION}`);
  assert.ok(Array.isArray(report.findings), "the report has findings");
  assert.ok(typeof report.meets === "boolean", "the report has meets");

  const history = store.list();
  assert.equal(history.length, 1, "the run is stored and readable");
  assert.equal(history[0]?.folder, sample);
  await writeFileSync(join(out, "report.json"), JSON.stringify(saved.report, null, 2));

  await rm(sample, { recursive: true, force: true });
}

await main();
