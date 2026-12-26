import type { SlpcApproveResult, SlpcListItem } from "@brewbot/contracts/ipc";
import type { PhoneChatPage, PhoneChatSummary } from "@brewbot/contracts/phone-chat";
import { sourceText } from "@brewbot/i18n/source";
import { fireEvent, render, screen, waitFor } from "@solidjs/testing-library";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { PhoneChatScreen } from "./PhoneChatScreen";

const TOKEN = "phone-token";
const CHAT: PhoneChatSummary = {
  kind: "channel",
  id: "team",
  name: "Demo project",
  preview: "",
  at: null,
  unread: 0,
  working: false,
  face: null,
};
const PAGE: PhoneChatPage = {
  name: "Demo project",
  messages: [],
  olderCursor: null,
  readThrough: null,
  working: false,
  waitsForComputer: false,
  members: [],
  toApprove: 1,
};
const ITEM: SlpcListItem = {
  id: 7,
  type: "Task",
  title: "Login page",
  description: "",
  acceptanceCriteria: "The form submits.",
  state: "New",
  priority: "P2",
  severity: null,
  parentId: null,
  assigneeAgentId: "peer",
  assigneeLabel: "Peer",
  worktreePath: null,
  worktreeBranch: null,
  specPath: null,
  channelId: "team",
  rootTaskId: null,
  approvedAt: null,
  approvedBy: null,
  goal: false,
  taskOutcome: null,
  qcTaskId: null,
  createdAt: "2026-12-26T00:00:00.000Z",
  updatedAt: "2026-12-26T00:00:01.000Z",
  childTotal: 0,
  childDone: 0,
  allowedNextStates: ["Accepted"],
};

let item: SlpcListItem;
let result: SlpcApproveResult;
let sent: string[];

beforeEach(() => {
  item = ITEM;
  sent = [];
  window.history.replaceState(null, "", `/#${TOKEN}`);
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  vi.stubGlobal("fetch", async (path: string, init: RequestInit) => {
    if (typeof init.body === "string") {
      sent.push(init.body);
      if (result.items[0]?.approved) item = { ...ITEM, state: "Active", approvedAt: ITEM.updatedAt };
      return Response.json(result);
    }
    return Response.json(path.startsWith("/api/chats") ? [CHAT] : path.startsWith("/api/work") ? [item] : PAGE);
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
  window.history.replaceState(null, "", "/");
});

async function openWork(): Promise<void> {
  render(PhoneChatScreen);
  await fireEvent.click(await screen.findByRole("button", { name: /Demo project/u }));
  await fireEvent.click(await screen.findByRole("button", { name: /Work.*1 to approve/u }));
}

test("approves the shown revision of an item from the Work of its project", async () => {
  result = { items: [{ itemId: 7, approved: true, error: null, item: null }] };
  await openWork();
  expect(await screen.findByRole("heading", { name: "Needs you" })).toBeTruthy();
  await fireEvent.click(screen.getByRole("button", { name: "Approve" }));
  expect(await screen.findByRole("heading", { name: "In progress" })).toBeTruthy();
  expect(sent.map((body) => JSON.parse(body))).toEqual([
    { channelId: "team", items: [{ itemId: 7, updatedAt: ITEM.updatedAt }] },
  ]);
  expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
});

test("says why an item was not approved", async () => {
  result = { items: [{ itemId: 7, approved: false, error: sourceText("error.slpc.changed"), item: null }] };
  await openWork();
  await fireEvent.click(await screen.findByRole("button", { name: "Approve" }));
  expect((await screen.findByRole("alert")).textContent).toContain("changed after you read it");
});

test("puts the token in the address only while the home screen note is open", async () => {
  render(PhoneChatScreen);
  await waitFor(() => expect(window.location.hash).toBe(""));
  const pin = await screen.findByRole("button", { name: "Add to the home screen" });
  await fireEvent.click(pin);
  expect(window.location.hash).toBe(`#${TOKEN}`);
  await fireEvent.click(await screen.findByRole("button", { name: "Done" }));
  expect(window.location.hash).toBe("");
  await fireEvent.click(pin);
  await fireEvent.click(await screen.findByRole("button", { name: /Demo project/u }));
  expect(window.location.hash).toBe("");
});
