import type { PhoneChatMessage } from "@brewbot/contracts/phone-chat";
import { expect, test } from "vitest";
import { withLatestMessages } from "./phone-chat-messages";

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
