import {
  isSlpcApproveResult,
  type SlpcApproveEntry,
  type SlpcApproveResult,
  type SlpcListItem,
} from "@brewbot/contracts/ipc";
import {
  isPhoneChatPage,
  isPhoneChatSummaries,
  isPhoneChatWork,
  PHONE_CHAT_ROUTES,
  type PhoneChatPage,
  type PhoneChatSummary,
  type PhoneChatTarget,
} from "@brewbot/contracts/phone-chat";

const TOKEN_KEY = "brewbot-phone-chat-token";
const REQUEST_TIMEOUT_MS = 15_000;

export type PhoneChatFailure = "not_paired" | "missing" | "refused" | "offline";
export type PhoneChatAnswer<Value> = { ok: true; value: Value } | { ok: false; failure: PhoneChatFailure };

export function takePairingToken(): string | null {
  const token = window.location.hash.slice(1);
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
    showTokenInAddress(null);
  }
  return token || localStorage.getItem(TOKEN_KEY);
}

/** The home screen of an iPhone saves the address and not the storage of the page, so the address needs the token. */
export function showTokenInAddress(token: string | null): void {
  window.history.replaceState(null, "", `${window.location.pathname}${token ? `#${token}` : ""}`);
}

export function newMessageId(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function readChats(token: string): Promise<PhoneChatAnswer<PhoneChatSummary[]>> {
  return call(token, PHONE_CHAT_ROUTES.chats, isPhoneChatSummaries);
}

export function readPage(
  token: string,
  target: PhoneChatTarget,
  before: string | null,
): Promise<PhoneChatAnswer<PhoneChatPage>> {
  const query = new URLSearchParams({ kind: target.kind, id: target.id });
  if (before !== null) query.set("before", before);
  return call(token, `${PHONE_CHAT_ROUTES.messages}?${query}`, isPhoneChatPage);
}

export function markRead(token: string, target: PhoneChatTarget, through: string): Promise<PhoneChatAnswer<unknown>> {
  return call(token, PHONE_CHAT_ROUTES.read, isAnything, { kind: target.kind, id: target.id, through });
}

export function sendText(
  token: string,
  target: PhoneChatTarget,
  text: string,
  messageId: string,
): Promise<PhoneChatAnswer<unknown>> {
  return call(token, PHONE_CHAT_ROUTES.messages, isAnything, { kind: target.kind, id: target.id, text, messageId });
}

export function readWork(token: string, channelId: string): Promise<PhoneChatAnswer<SlpcListItem[]>> {
  return call(token, `${PHONE_CHAT_ROUTES.work}?${new URLSearchParams({ id: channelId })}`, isPhoneChatWork);
}

export function approveWork(
  token: string,
  channelId: string,
  items: SlpcApproveEntry[],
): Promise<PhoneChatAnswer<SlpcApproveResult>> {
  return call(token, PHONE_CHAT_ROUTES.work, isSlpcApproveResult, { channelId, items });
}

async function call<Value>(
  token: string,
  path: string,
  guard: (value: unknown) => value is Value,
  body?: object,
): Promise<PhoneChatAnswer<Value>> {
  try {
    const response = await fetch(path, {
      cache: "no-store",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      headers: { authorization: `Bearer ${token}`, ...(body ? { "content-type": "application/json" } : {}) },
      ...(body ? { method: "POST", body: JSON.stringify(body) } : {}),
    });
    if (response.status === 401) return { ok: false, failure: "not_paired" };
    if (response.status === 404) return { ok: false, failure: "missing" };
    if (!response.ok) return { ok: false, failure: "refused" };
    const value = await response.json();
    return guard(value) ? { ok: true, value } : { ok: false, failure: "offline" };
  } catch {
    return { ok: false, failure: "offline" };
  }
}

function isAnything(value: unknown): value is unknown {
  return value !== undefined;
}
