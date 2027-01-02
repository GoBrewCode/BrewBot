import type { PhoneChatMessage, PhoneChatPage } from "@brewbot/contracts/phone-chat";

export const MESSAGE_RECONCILE_STEPS = 10;

export function withLatestMessages(
  shown: readonly PhoneChatMessage[],
  latest: readonly PhoneChatMessage[],
): PhoneChatMessage[] {
  if (shown.length > 0 && latest.length === 0) return [...shown];
  const ids = new Set(latest.map((message) => message.id));
  const firstShared = shown.findIndex((message) => ids.has(message.id));
  const earlier = firstShared < 0 ? [] : shown.slice(0, firstShared);
  return [...earlier, ...latest];
}

export interface ReconcileResult {
  messages: readonly PhoneChatMessage[];
  olderCursor: string | null;
  restart: boolean;
}

export async function reconcileMessages(
  fetchPage: (before: string) => Promise<PhoneChatPage>,
  shown: readonly PhoneChatMessage[],
  latest: PhoneChatPage,
): Promise<ReconcileResult> {
  if (shown.length > 0 && latest.messages.length === 0)
    return { messages: [...shown], olderCursor: latest.olderCursor, restart: false };
  const latestIds = new Set(latest.messages.map((message) => message.id));
  const firstShared = shown.findIndex((message) => latestIds.has(message.id));
  if (firstShared >= 0)
    return {
      messages: join(shown.slice(0, firstShared), latest.messages),
      olderCursor: latest.olderCursor,
      restart: false,
    };
  const shownIds = new Set(shown.map((message) => message.id));
  const walked: PhoneChatMessage[] = [];
  let cursor = latest.olderCursor;
  for (let step = 0; cursor !== null && step < MESSAGE_RECONCILE_STEPS; step += 1) {
    const page = await fetchPage(cursor);
    walked.unshift(...page.messages);
    const found = page.messages.findIndex((message) => shownIds.has(message.id));
    if (found >= 0) {
      const anchor = page.messages[found]?.id;
      const firstShown = shown.findIndex((message) => message.id === anchor);
      return {
        messages: join(shown.slice(0, firstShown), walked, latest.messages),
        olderCursor: page.olderCursor,
        restart: false,
      };
    }
    if (page.messages.length === 0 && page.olderCursor === cursor) break;
    cursor = page.olderCursor;
  }
  return { messages: latest.messages, olderCursor: latest.olderCursor, restart: shown.length > 0 };
}

function join(...parts: readonly (readonly PhoneChatMessage[])[]): PhoneChatMessage[] {
  const seen = new Set<string>();
  const joined: PhoneChatMessage[] = [];
  for (const part of parts)
    for (const message of part) {
      if (seen.has(message.id)) continue;
      seen.add(message.id);
      joined.push(message);
    }
  return joined;
}
