import type { PhoneChatMessage } from "@brewbot/contracts/phone-chat";

export function withLatestMessages(
  shown: readonly PhoneChatMessage[],
  latest: readonly PhoneChatMessage[],
): PhoneChatMessage[] {
  const ids = new Set(latest.map((message) => message.id));
  const firstShared = shown.findIndex((message) => ids.has(message.id));
  const earlier = firstShared < 0 ? [] : shown.slice(0, firstShared);
  return [...earlier, ...latest];
}
