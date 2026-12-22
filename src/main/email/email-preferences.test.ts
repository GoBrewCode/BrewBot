import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Effect } from "effect";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { EmailPreferenceStore } from "./email-preferences";

describe("email switch default", () => {
  let dir: string;
  let path: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "email-prefs-"));
    path = join(dir, "email-preferences.json");
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  async function load(): Promise<boolean> {
    const store = new EmailPreferenceStore(path);
    await Effect.runPromise(store.load());
    return store.get().enabled;
  }

  it("is off when no file exists", async () => {
    expect(await load()).toBe(false);
  });

  it("is off when the file has no enabled field", async () => {
    await writeFile(path, JSON.stringify({ version: 1, tags: [] }));
    expect(await load()).toBe(false);
  });

  it("stays on when the file saves true", async () => {
    await writeFile(path, JSON.stringify({ version: 1, enabled: true }));
    expect(await load()).toBe(true);
  });
});
