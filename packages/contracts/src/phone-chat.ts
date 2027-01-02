import { type AvatarHue, isAvatarHue } from "./ipc-agent-identity";
import { isSlpcItemPage, type SlpcListItem } from "./ipc-slpc-board";
import { isBoolean, isDynamicRecord, isNumber, isString } from "./runtime-values";

export const PHONE_CHAT_ROUTES = {
  chats: "/api/chats",
  messages: "/api/messages",
  read: "/api/read",
  work: "/api/work",
} as const;

export const PHONE_CHAT_KINDS = ["agent", "channel"] as const;
export type PhoneChatKind = (typeof PHONE_CHAT_KINDS)[number];

export interface PhoneChatTarget {
  kind: PhoneChatKind;
  id: string;
}

export interface PhoneChatFace {
  seed: string;
  hue: AvatarHue | null;
}

export interface PhoneChatSummary extends PhoneChatTarget {
  name: string;
  preview: string;
  at: string | null;
  unread: number;
  working: boolean;
  face: PhoneChatFace | null;
}

export interface PhoneChatMessage {
  id: string;
  author: string;
  mine: boolean;
  text: string;
  at: string;
  files: number;
  streaming: boolean;
  failed: boolean;
}

export interface PhoneChatPage {
  name: string;
  messages: PhoneChatMessage[];
  olderCursor: string | null;
  readThrough: string | null;
  working: boolean;
  waitsForComputer: boolean;
  members: string[];
  /** Work items that wait for approval. Null when the chat has no Work. */
  toApprove: number | null;
}

export interface PhoneChatLink {
  url: string;
  network: "local" | "tailscale" | "name";
}

export interface PhoneChatStatus {
  on: boolean;
  links: PhoneChatLink[];
  portMoved: boolean;
}

export function isPhoneChatStatus(value: unknown): value is PhoneChatStatus {
  return (
    isDynamicRecord(value) &&
    isBoolean(value.on) &&
    isListOf(value.links, isPhoneChatLink) &&
    isBoolean(value.portMoved)
  );
}

export function isPhoneChatSummaries(value: unknown): value is PhoneChatSummary[] {
  return isListOf(value, isPhoneChatSummary);
}

export function isPhoneChatPage(value: unknown): value is PhoneChatPage {
  return (
    isDynamicRecord(value) &&
    isString(value.name) &&
    isListOf(value.messages, isPhoneChatMessage) &&
    isNullableString(value.olderCursor) &&
    isNullableString(value.readThrough) &&
    isBoolean(value.working) &&
    isBoolean(value.waitsForComputer) &&
    isListOf(value.members, isString) &&
    (value.toApprove === null || isNumber(value.toApprove))
  );
}

export function isPhoneChatWork(value: unknown): value is SlpcListItem[] {
  return Array.isArray(value) && isSlpcItemPage({ items: value, total: value.length, page: 1 });
}

export function isPhoneChatKind(value: unknown): value is PhoneChatKind {
  return value === "agent" || value === "channel";
}

function isPhoneChatLink(value: unknown): value is PhoneChatLink {
  return (
    isDynamicRecord(value) &&
    isString(value.url) &&
    (value.network === "local" || value.network === "tailscale" || value.network === "name")
  );
}

function isPhoneChatSummary(value: unknown): value is PhoneChatSummary {
  return (
    isDynamicRecord(value) &&
    isPhoneChatKind(value.kind) &&
    isString(value.id) &&
    isString(value.name) &&
    isString(value.preview) &&
    isNullableString(value.at) &&
    isNumber(value.unread) &&
    isBoolean(value.working) &&
    (value.face === null || isPhoneChatFace(value.face))
  );
}

function isPhoneChatFace(value: unknown): value is PhoneChatFace {
  return isDynamicRecord(value) && isString(value.seed) && (value.hue === null || isAvatarHue(value.hue));
}

function isPhoneChatMessage(value: unknown): value is PhoneChatMessage {
  return (
    isDynamicRecord(value) &&
    isString(value.id) &&
    isString(value.author) &&
    isBoolean(value.mine) &&
    isString(value.text) &&
    isString(value.at) &&
    isNumber(value.files) &&
    isBoolean(value.streaming) &&
    isBoolean(value.failed)
  );
}

function isNullableString(value: unknown): value is string | null {
  return value === null || isString(value);
}

function isListOf<Entry>(value: unknown, guard: (entry: unknown) => entry is Entry): value is Entry[] {
  return Array.isArray(value) && value.every(guard);
}
