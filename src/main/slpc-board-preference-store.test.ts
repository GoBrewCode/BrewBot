// @vitest-environment node
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Effect } from "effect";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createSlpcBoardPreferenceStore, slpcBoardSettingsStore } from "./slpc-board-preference-store";

let root: string;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "brewbot-slpc-board-pref-"));
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

describe("R-SB-07 SLPC board preference file", () => {
  it("R-SB-07 defaults to off, and saves and reloads the switch in brewbot-slpc-board-v1.json", async () => {
    const path = join(root, "brewbot-slpc-board-v1.json");
    const first = createSlpcBoardPreferenceStore(path);
    await Effect.runPromise(first.load());
    expect(first.get()).toEqual({ enabled: false });

    await Effect.runPromise(slpcBoardSettingsStore(first).set({ enabled: true }));
    expect(JSON.parse(await readFile(path, "utf8"))).toEqual({ version: 1, enabled: true });

    const second = createSlpcBoardPreferenceStore(path);
    await Effect.runPromise(second.load());
    expect(second.get()).toEqual({ enabled: true });
  });

  it("R-SB-07 falls back to off when the file has a wrong shape", async () => {
    const path = join(root, "brewbot-slpc-board-v1.json");
    await writeFile(path, JSON.stringify({ version: 2, enabled: true }));
    const store = createSlpcBoardPreferenceStore(path);
    await Effect.runPromise(store.load());
    expect(store.get()).toEqual({ enabled: false });
  });
});
