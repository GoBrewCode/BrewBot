import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defaultFollowUpPreferences } from "@brewbot/contracts/follow-up-preferences";
import { Effect } from "effect";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { CentralAuthManager } from "./central-auth-manager";

let folder = "";
beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "brewbot-local-account-"));
});
afterEach(() => rm(folder, { recursive: true, force: true }));

const fetcher = vi.fn<typeof fetch>();

function manager() {
  return new CentralAuthManager({
    apiUrl: "https://account.example",
    storagePath: join(folder, "session.bin"),
    localAccountPath: join(folder, "local.json"),
    encrypt: (value) => Buffer.from(value),
    decrypt: (value) => value.toString(),
    fetch: fetcher,
  });
}

async function signedIn(auth: CentralAuthManager) {
  const state = await Effect.runPromise(auth.initialize());
  if (state.status !== "signed_in") throw new Error(`Unexpected state: ${state.status}`);
  return state;
}

it("opens without a sign-in, keeps the same owner and never uses the network", async () => {
  const first = await signedIn(manager());
  expect(first.local).toBe(true);

  const auth = manager();
  expect((await signedIn(auth)).user).toMatchObject(first.user);
  await expect(Effect.runPromise(auth.requestAuthorized("/v1/me", {}, String))).rejects.toThrow();
  await Effect.runPromise(auth.requestEmailCode("person@example.com").pipe(Effect.ignore));
  expect(fetcher).not.toHaveBeenCalled();
});

it("keeps the owner of an earlier sign-in, without its session", async () => {
  const user = { id: "user-1", email: "person@example.com", name: "Person", avatarUrl: "/avatar.png" };
  const session = JSON.stringify({ version: 2, sessionToken: "secret-token", teamHostTokens: {}, user });
  await writeFile(join(folder, "session.bin"), Buffer.from(session).toString("base64"));

  const auth = manager();
  expect((await signedIn(auth)).user).toMatchObject({ id: "user-1", email: "person@example.com", avatarUrl: null });
  expect(auth.hasSession()).toBe(false);
  expect(await readFile(join(folder, "local.json"), "utf8")).not.toContain("secret-token");
});

it("saves the chat color and refuses follow-up settings from an old revision", async () => {
  const auth = manager();
  await signedIn(auth);
  const preferences = defaultFollowUpPreferences("UTC");
  await Effect.runPromise(auth.updateChatColor("#3366ff"));
  await Effect.runPromise(auth.updateFollowUpPreferences(preferences));
  await expect(Effect.runPromise(auth.updateFollowUpPreferences(preferences))).rejects.toThrow();

  const { user } = await signedIn(manager());
  expect(user.chatColor).toBe("#3366ff");
  expect(user.followUpPreferences?.revision).toBe(preferences.revision + 1);
});

it("does not replace a damaged owner file with a new owner", async () => {
  await writeFile(join(folder, "local.json"), "{");
  expect((await Effect.runPromise(manager().initialize())).status).toBe("error");
  expect(await readFile(join(folder, "local.json"), "utf8")).toBe("{");
});
