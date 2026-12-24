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

async function loadWith(content: string | null): Promise<{ enabled: boolean }> {
  const path = join(root, "brewbot-slpc-board-v1.json");
  if (content !== null) await writeFile(path, content);
  const store = createSlpcBoardPreferenceStore(path);
  await Effect.runPromise(store.load());
  return store.get();
}

describe("R-SW-10 Harness switch default", () => {
  it("R-SW-10 is on for a new machine, where the preference file does not exist yet", async () => {
    expect(await loadWith(null)).toEqual({ enabled: true });
  });

  it("R-SW-10 stays off when a person turned it off, and on when a person turned it on", async () => {
    expect(await loadWith(JSON.stringify({ version: 1, enabled: false }))).toEqual({ enabled: false });
    expect(await loadWith(JSON.stringify({ version: 1, enabled: true }))).toEqual({ enabled: true });
  });

  it("R-SW-10 a damaged preference file loads as off, so it never turns Harness on by itself", async () => {
    expect(await loadWith(JSON.stringify({ version: 2, enabled: true }))).toEqual({ enabled: false });
    expect(await loadWith("{ not json")).toEqual({ enabled: false });
  });
});

describe("R-SB-07 SLPC board preference file", () => {
  it("R-SB-07 saves and reloads the switch in brewbot-slpc-board-v1.json", async () => {
    const path = join(root, "brewbot-slpc-board-v1.json");
    const first = createSlpcBoardPreferenceStore(path);
    await Effect.runPromise(first.load());
    expect(first.get()).toEqual({ enabled: true });

    await Effect.runPromise(slpcBoardSettingsStore(first).set({ enabled: false }));
    expect(JSON.parse(await readFile(path, "utf8"))).toEqual({ version: 1, enabled: false });

    const second = createSlpcBoardPreferenceStore(path);
    await Effect.runPromise(second.load());
    expect(second.get()).toEqual({ enabled: false });
  });

  it("keeps the channels with auto accept, and refuses a damaged list", async () => {
    const path = join(root, "brewbot-slpc-board-v1.json");
    const first = createSlpcBoardPreferenceStore(path);
    const settings = { enabled: true, autoAcceptChannels: ["channel-a"] };
    await Effect.runPromise(slpcBoardSettingsStore(first).set(settings));
    const second = createSlpcBoardPreferenceStore(path);
    await Effect.runPromise(second.load());
    expect(second.get()).toEqual(settings);

    expect(await loadWith(JSON.stringify({ version: 1, enabled: true, autoAcceptChannels: [7] }))).toEqual({
      enabled: false,
    });
  });
});
