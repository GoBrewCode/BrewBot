import type { PhoneChatMessage, PhoneChatPage } from "@brewbot/contracts/phone-chat";
import { expect, test } from "vitest";
import { reconcileMessages, withLatestMessages } from "./phone-chat-messages";

function message(id: string, text = id): PhoneChatMessage {
  return {
    id,
    text,
    author: "Lead",
    mine: false,
    at: "2026-12-26T00:00:00Z",
    files: 0,
    streaming: false,
    failed: false,
  };
}

const ids = (messages: readonly PhoneChatMessage[]) => messages.map((item) => item.id);

test("keeps earlier messages when the newest page moves on", () => {
  const shown = [message("1"), message("2"), message("3")];
  expect(ids(withLatestMessages(shown, [message("2"), message("3"), message("4")]))).toEqual(["1", "2", "3", "4"]);
});

test("takes the new text of a message and drops a deleted one", () => {
  const next = withLatestMessages([message("1"), message("2"), message("3")], [message("1", "new"), message("3")]);
  expect(next.map((item) => item.text)).toEqual(["new", "3"]);
});

test("starts again when the newest page shares no message", () => {
  expect(ids(withLatestMessages([message("1")], [message("8"), message("9")]))).toEqual(["8", "9"]);
});

test("keeps shown messages when the newest page has none", () => {
  expect(ids(withLatestMessages([message("1"), message("2")], []))).toEqual(["1", "2"]);
});

const page = (messages: PhoneChatMessage[], olderCursor: string | null): PhoneChatPage => ({
  name: "",
  messages,
  olderCursor,
  readThrough: null,
  working: false,
  waitsForComputer: false,
  members: [],
  toApprove: null,
});

const walker = (pages: Record<string, PhoneChatPage>) => {
  const calls: string[] = [];
  const fetchPage = async (before: string): Promise<PhoneChatPage> => {
    calls.push(before);
    return pages[before] ?? page([], null);
  };
  return { fetchPage, calls };
};

test("an answer after 600 hidden lines walks back until it reaches the shown ones", async () => {
  const shown = [message("1"), message("2"), message("3")];
  const { fetchPage, calls } = walker({
    cursor6: page([message("4")], "cursor5"),
    cursor5: page([], "cursor4"),
    cursor4: page([], "cursor3"),
    cursor3: page([message("2"), message("3")], "cursor2"),
  });
  const joined = await reconcileMessages(fetchPage, shown, page([message("4")], "cursor6"));
  expect(ids(joined.messages)).toEqual(["1", "2", "3", "4"]);
  expect(joined.restart).toBe(false);
  expect(calls.length).toBeLessThanOrEqual(4);
  expect(joined.olderCursor).toBe("cursor2");
});

test("walking back past the step limit restarts from the newest page", async () => {
  const shown = [message("1")];
  const pages: Record<string, PhoneChatPage> = {};
  for (let index = 0; index < 24; index += 1)
    pages[`cursor${index}`] = page([message(`x${index}`)], index === 0 ? null : `cursor${index - 1}`);
  const { fetchPage } = walker(pages);
  const joined = await reconcileMessages(fetchPage, shown, page([message("x0")], "cursor0"));
  expect(joined.restart).toBe(true);
  expect(ids(joined.messages)).toEqual(["x0"]);
});

test("a shared message in the newest page joins without walking", async () => {
  const shown = [message("1"), message("2"), message("3")];
  const { fetchPage, calls } = walker({});
  const joined = await reconcileMessages(fetchPage, shown, page([message("3"), message("4")], "cursor9"));
  expect(ids(joined.messages)).toEqual(["1", "2", "3", "4"]);
  expect(joined.olderCursor).toBe("cursor9");
  expect(calls).toEqual([]);
});
