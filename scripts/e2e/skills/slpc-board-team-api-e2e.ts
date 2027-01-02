import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  type ChannelCommand,
  decodeChannel,
  isSlpcApplyResult,
  isSlpcBoardSettings,
  isSlpcChannelRoles,
  isSlpcFactoryRunPage,
  isSlpcFactorySeries,
  isSlpcFactorySummary,
  isSlpcItemDetail,
  isSlpcItemPage,
  isSlpcOverview,
  type SlpcRole,
} from "@brewbot/contracts/ipc";
import { guardedDecoder } from "@brewbot/contracts/ipc-decoding";
import { TEAM_API_ROUTES } from "@brewbot/contracts/team-api-routes";
import {
  TEAM_APP_VERSION_HEADER,
  TEAM_PROTOCOL_V1_WEBSOCKET,
  TEAM_PROTOCOL_VERSION_HEADER,
} from "@brewbot/contracts/team-protocol";
import { CHANNEL_ROUTES } from "@brewbot/contracts/team-protocol/channels-v1";
import { teamCapabilitiesForProtocol, teamCapabilityHeaders } from "@brewbot/contracts/team-protocol/current";
import {
  SLPC_BOARD_CAPABILITY,
  SLPC_BOARD_CODECS,
  SLPC_BOARD_ROUTES,
  SLPC_FACTORY_CAPABILITY,
  SLPC_FACTORY_ROUTES,
  slpcBoardEvent,
} from "@brewbot/contracts/team-protocol/slpc-board-v1";
import { TEAM_PROTOCOL_V9 } from "@brewbot/contracts/team-protocol/v9";
import { TEAM_PROTOCOL_V10 } from "@brewbot/contracts/team-protocol/v10";
import { VAULT_CAPABILITY } from "@brewbot/contracts/team-protocol/vault-v1";
import { sourceText } from "@brewbot/i18n/source";
import { plugin } from "bun";
import { Effect } from "effect";
import type { AgentBrowserHost } from "../../../src/backend/agent/turn-lifecycle";
import { AgentService } from "../../../src/backend/agent-service";
import { AgentStore } from "../../../src/backend/agent-store";
import { BrewBotDatabase } from "../../../src/backend/brewbot-database";
import { runCauseEffect } from "../../../src/backend/effect-boundary";
import { MailboxStore } from "../../../src/backend/mailbox/mailbox-store";
import { SidebarLayoutStore } from "../../../src/backend/sidebar-layout-store";
import { createSlpcBoard, type SlpcBoardHandle } from "../../../src/backend/slpc-board/slpc-board";
import { slpcGroupPort } from "../../../src/backend/slpc-board/slpc-group-port";
import type { TeamApiBrowser } from "../../../src/main/team-api/dependencies";
import { emptyChannelDraft } from "../../../src/renderer/src/features/channels/channels-draft";

const OUT = resolve(import.meta.dirname, "../../../.brewbot-build/slpc-board-team-api-e2e");
const HOST_VERSION = "0.0.0-e2e";
const OWNER = { username: "owner-user", password: "owner-password-123" };
const ADMIN = { username: "admin-user", password: "admin-password-123" };
const MEMBER = { username: "member-user", password: "member-password-123" };
const HOST_PERSON = "Ada";
const STEP_DEADLINE_MS = 30_000;

plugin({
  name: "slpc-board-team-api-electron-boundary",
  setup(build) {
    class Inert {}
    build.module("electron", () => ({
      loader: "object",
      exports: {
        app: { getPath: () => tmpdir(), getVersion: () => HOST_VERSION, isPackaged: false, on: () => undefined },
        BrowserWindow: Object.assign(class extends Inert {}, { getAllWindows: () => [] }),
        MessageChannelMain: class extends Inert {},
        Notification: Object.assign(class extends Inert {}, { isSupported: () => false }),
        clipboard: {},
        dialog: {},
        ipcMain: { handle: () => undefined, removeHandler: () => undefined, on: () => undefined },
        nativeImage: {},
        net: {},
        powerMonitor: { on: () => undefined },
        safeStorage: { isEncryptionAvailable: () => false },
        screen: {},
        session: {},
        shell: { openExternal: async () => undefined },
        systemPreferences: {},
        webContents: { getAllWebContents: () => [] },
      },
    }));
  },
});

const { TeamApiServer } = await import("../../../src/main/team-api/team-api-server");
const { AGENT_ACCESS_FILE, AgentAccessStore } = await import("../../../src/main/agents/agent-access-store");
const { TeamStore } = await import("../../../src/main/host/team-store");

interface Step {
  name: string;
  passed: boolean;
  detail?: unknown;
  error?: string;
}

const report: { passed: boolean; unverified: string[]; steps: Step[] } = {
  passed: false,
  unverified: [
    "WebRTC: the clients use HTTP and the event socket.",
    "Bots: no provider is signed in, so no agent turn runs.",
  ],
  steps: [],
};

async function step<T>(
  name: string,
  run: () => Promise<T>,
  summarize: (value: T) => unknown = (value) => value,
): Promise<T> {
  process.stdout.write(`- ${name}\n`);
  let deadline: ReturnType<typeof setTimeout> | undefined;
  try {
    const value = await Promise.race([
      run(),
      new Promise<never>((_, reject) => {
        deadline = setTimeout(() => reject(new Error(`No result within ${STEP_DEADLINE_MS} ms.`)), STEP_DEADLINE_MS);
      }),
    ]);
    report.steps.push({ name, passed: true, detail: summarize(value) });
    return value;
  } catch (error) {
    report.steps.push({ name, passed: false, error: error instanceof Error ? error.message : String(error) });
    throw error;
  } finally {
    clearTimeout(deadline);
  }
}

type Json = string | number | boolean | null | Json[] | { [key: string]: Json };
type JsonObject = { [key: string]: Json };

function isRecord(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function record(value: unknown, label: string): JsonObject {
  assert.ok(isRecord(value), `${label} is not an object.`);
  return value;
}

function text(value: unknown, label: string): string {
  assert.equal(typeof value, "string", `${label} is not text.`);
  return String(value);
}

function list(value: unknown, label: string): unknown[] {
  assert.ok(Array.isArray(value), `${label} is not a list.`);
  return value;
}

const unused = () => Effect.die(new Error("Not used by this check."));
const agentBrowser: AgentBrowserHost = {
  listTabs: () => [],
  toolCanUseTab: () => false,
  beginTakeover: unused,
  endTakeover: () => {},
  userControlTabFor: () => null,
  awaitUserControlRelease: unused,
  resolveUploadTarget: unused,
  handleDynamicTool: unused,
  onChanged: () => () => {},
  onControlChanged: () => () => {},
  onDocumentChanged: () => () => {},
  clearControls: () => {},
  endControl: () => {},
  close: () => Effect.void,
  clearAgentSession: () => Effect.void,
  shareTab: () => undefined,
  unshareThread: () => undefined,
  agentTab: () => null,
};
const teamBrowser: TeamApiBrowser = {
  listTabs: () => [],
  getControlState: () => ({ sessions: [] }),
  open: unused,
  activate: unused,
  navigate: unused,
  reload: unused,
  stop: unused,
  answerPermission: unused,
  takeUserControl: unused,
  startTeach: unused,
  stopTeach: () => [],
  releaseUserControl: () => {},
  releaseUserControlHeldBy: () => {},
  releaseUserControlRefused: () => {},
  close: unused,
  capturePreview: unused,
  setVisible: unused,
  getDisplayState: () => ({ tabs: [], activeTabId: null }),
  loadUrl: unused,
  isPrivate: () => false,
  startView: unused,
  dispatchViewInput: unused,
  copyViewSelection: unused,
  answerViewDialog: unused,
  importSignIn: unused,
  answerHttpSignIn: unused,
  changeElementNotes: unused,
  takeElementNotes: unused,
};

const root = await mkdtemp(join(tmpdir(), "openbot-slpc-board-team-api-"));
const userData = join(root, "user-data");
const home = join(root, "home");
const skillInstalls: string[] = [];

interface Host {
  database: BrewBotDatabase;
  agents: AgentService;
  board: SlpcBoardHandle;
  server: InstanceType<typeof TeamApiServer>;
  team: InstanceType<typeof TeamStore>;
  port: number;
}

let host: Host | null = null;
const sockets: WebSocket[] = [];

async function startHost(): Promise<Host> {
  const database = new BrewBotDatabase(userData);
  const agentStore = new AgentStore(userData, home, database);
  const mailbox = new MailboxStore(userData, agentStore.sharedRoot, agentStore.database);
  const sidebar = new SidebarLayoutStore(join(userData, "sidebar-layout.json"));
  const team = new TeamStore(join(userData, "openbot-team-server-v2.json"));
  const access = new AgentAccessStore(join(userData, AGENT_ACCESS_FILE));
  await runCauseEffect(sidebar.initialize());
  await runCauseEffect(agentStore.initialize());
  await runCauseEffect(mailbox.initialize());
  await runCauseEffect(team.initialize());
  assert.equal(await runCauseEffect(access.load()), true, "The roles file did not load.");
  if (!team.getIdentity()) await runCauseEffect(team.configure("E2E Host", OWNER.username, OWNER.password));
  const agents = new AgentService({ store: agentStore, mailbox, browser: agentBrowser, sidebarLayout: sidebar });
  const board = await Effect.runPromise(
    createSlpcBoard({
      database,
      changed: () => agents.notifySlpcBoardChanged(),
      group: slpcGroupPort(agents.channels, () => ({ id: "host-person", name: HOST_PERSON })),
    }),
  );
  const server = new TeamApiServer({
    store: team,
    agents,
    mailbox,
    browser: teamBrowser,
    sidebarLayout: sidebar,
    appVersion: HOST_VERSION,
    hiddenAgents: agents,
    agentAccess: access,
    channels: agents.channels,
    slpcBoard: {
      ...board,
      hostPerson: () => HOST_PERSON,
      installTeamSkills: async (channelId) => void skillInstalls.push(channelId),
    },
  });
  const port = await Effect.runPromise(server.start());
  return { database, agents, board, server, team, port };
}

async function stopHost(): Promise<void> {
  if (!host) return;
  const stopping = host;
  host = null;
  await Effect.runPromise(stopping.server.stop()).catch(() => undefined);
  await Effect.runPromise(stopping.board.close()).catch(() => undefined);
  await runCauseEffect(stopping.agents.stop()).catch(() => undefined);
  stopping.database.close();
}

function current(): Host {
  assert.ok(host, "The host is not running.");
  return host;
}

async function call(
  method: string,
  path: string,
  input: { token?: string; body?: unknown; capabilities?: readonly string[]; protocol?: number } = {},
): Promise<{ status: number; body: unknown }> {
  const protocol = input.protocol ?? TEAM_PROTOCOL_V10;
  const headers: Record<string, string> = {
    Accept: "application/json",
    [TEAM_PROTOCOL_VERSION_HEADER]: String(protocol),
    [TEAM_APP_VERSION_HEADER]: HOST_VERSION,
    ...teamCapabilityHeaders(protocol, input.capabilities ?? teamCapabilitiesForProtocol(protocol)),
  };
  if (input.body !== undefined) headers["Content-Type"] = "application/json";
  if (input.token) headers.Authorization = `Bearer ${input.token}`;
  const response = await fetch(`http://127.0.0.1:${current().port}${path}`, {
    method,
    headers,
    body: input.body === undefined ? null : JSON.stringify(input.body),
  });
  const body = await response.text();
  return { status: response.status, body: body ? JSON.parse(body) : null };
}

async function wire(
  path: string,
  token: string,
  body: unknown,
  capabilities?: readonly string[],
): Promise<{ status: number; body: unknown }> {
  const codec = SLPC_BOARD_CODECS.get(path);
  assert.ok(codec, `No slpc-board-v1 codec for ${path}.`);
  codec.request(body);
  const response = await call("POST", path, { token, body, ...(capabilities ? { capabilities } : {}) });
  return { status: response.status, body: codec.response(response.status, response.body) };
}

async function ok<T>(path: string, token: string, body: unknown, decode: (value: unknown) => T): Promise<T> {
  const response = await wire(path, token, body);
  assert.equal(response.status, 200, `${path} returned ${response.status}: ${JSON.stringify(response.body)}`);
  return decode(response.body);
}

const decodeApplied = guardedDecoder(isSlpcApplyResult, "change result");
const decodeDetail = guardedDecoder(isSlpcItemDetail, "item");
const decodeRoles = guardedDecoder(isSlpcChannelRoles, "roles");

async function login(credentials: { username: string; password: string }): Promise<string> {
  const response = await call("POST", TEAM_API_ROUTES.auth.login, { body: credentials });
  assert.equal(response.status, 200, `Sign-in returned ${response.status}.`);
  return text(record(response.body, "login").sessionToken, "session token");
}

function typeOf(value: unknown): string[] {
  return isRecord(value) && typeof value.type === "string" ? [value.type] : [];
}

async function openEvents(token: string): Promise<{ socket: WebSocket; types: string[] }> {
  const socket = new WebSocket(`ws://127.0.0.1:${current().port}${TEAM_API_ROUTES.events}`, [
    TEAM_PROTOCOL_V1_WEBSOCKET,
    `openbot-token.${token}`,
  ]);
  sockets.push(socket);
  const types: string[] = [];
  socket.addEventListener("message", (event) => {
    types.push(...typeOf(JSON.parse(String(event.data))));
  });
  await new Promise<void>((resolveOpen, reject) => {
    socket.addEventListener("open", () => resolveOpen(), { once: true });
    socket.addEventListener("error", () => reject(new Error("The event socket did not open.")), { once: true });
  });
  const snapshot = nextMessage(socket, (value) =>
    isRecord(value) && value.type === "runtime-snapshot" ? value : null,
  );
  socket.send(
    JSON.stringify({
      type: "agent-event-scope",
      includeConversations: false,
      capabilities: ["agent-runtime-snapshots", SLPC_BOARD_CAPABILITY, VAULT_CAPABILITY],
    }),
  );
  await snapshot;
  return { socket, types };
}

function nextMessage<T>(socket: WebSocket, pick: (value: unknown) => T | null): Promise<T> {
  return new Promise((resolveMessage, reject) => {
    const onMessage = (event: MessageEvent) => {
      const picked = pick(JSON.parse(String(event.data)));
      if (picked === null) return;
      socket.removeEventListener("message", onMessage);
      resolveMessage(picked);
    };
    socket.addEventListener("message", onMessage);
    socket.addEventListener("close", (event) => reject(new Error(`The event socket closed: ${event.code}.`)), {
      once: true,
    });
  });
}

try {
  host = await startHost();
  const { adminToken, memberToken } = await step(
    "setup: an owner, an admin and a member",
    async () => {
      const join = async (role: "admin" | "member", person: typeof ADMIN) => {
        const invite = await runCauseEffect(current().team.createInvite(role));
        const joined = await call("POST", TEAM_API_ROUTES.join.server, {
          body: { inviteToken: invite.token, ...person },
        });
        assert.equal(joined.status, 201, `Join returned ${joined.status}.`);
        return login(person);
      };
      return { adminToken: await join("admin", ADMIN), memberToken: await join("member", MEMBER) };
    },
    () => ({ admin: ADMIN.username, member: MEMBER.username }),
  );

  await step("capability: protocol 10 sees slpc-board-v1 and protocol 9 does not", async () => {
    const capabilities = async (protocol: number) =>
      list(
        record((await call("GET", TEAM_API_ROUTES.compatibility, { protocol })).body, "compatibility").capabilities,
        "capabilities",
      );
    assert.ok((await capabilities(TEAM_PROTOCOL_V10)).includes(SLPC_BOARD_CAPABILITY));
    assert.ok(!(await capabilities(TEAM_PROTOCOL_V9)).includes(SLPC_BOARD_CAPABILITY));
    return { v10: true, v9: false };
  });

  await step("refusals: a member gets 403 on every route, a client without slpc-board-v1 gets 400", async () => {
    for (const path of Object.values(SLPC_BOARD_ROUTES)) {
      const refused = await call("POST", path, { token: memberToken, body: {} });
      assert.equal(refused.status, 403, `${path}: ${JSON.stringify(refused.body)}`);
    }
    const old = await wire(
      SLPC_BOARD_ROUTES.overview,
      adminToken,
      {},
      teamCapabilitiesForProtocol(TEAM_PROTOCOL_V10).filter((capability) => capability !== SLPC_BOARD_CAPABILITY),
    );
    assert.equal(old.status, 400, JSON.stringify(old.body));
    assert.ok(JSON.stringify(old.body).includes(sourceText("error.slpc.serverTooOld")));
    const invalid = await call("POST", SLPC_BOARD_ROUTES.item, { token: adminToken, body: { itemId: "one" } });
    assert.equal(invalid.status, 400, JSON.stringify(invalid.body));
    return { member: 403, withoutCapability: old.status, invalid: invalid.status };
  });

  await step("R-BKD-04 factory routes: a member gets 403, an admin reads summary, series and runs", async () => {
    for (const path of Object.values(SLPC_FACTORY_ROUTES)) {
      const refused = await call("POST", path, { token: memberToken, body: {} });
      assert.equal(refused.status, 403, `${path}: ${JSON.stringify(refused.body)}`);
    }
    const from = "2026-12-22T00:00:00.000Z";
    const to = "2026-12-23T00:00:00.000Z";
    const summary = await ok(SLPC_FACTORY_ROUTES.factory, adminToken, { channelId: "e2e-factory" }, (value) => {
      assert.ok(isSlpcFactorySummary(value), "factory summary has the contract shape");
      return value;
    });
    assert.equal(summary.concurrency.limit, null);
    await ok(
      SLPC_FACTORY_ROUTES.factorySeries,
      adminToken,
      { channelId: "e2e-factory", from, to, bucket: "hour" },
      (value) => {
        assert.ok(isSlpcFactorySeries(value), "factory series has the contract shape");
        return value;
      },
    );
    await ok(SLPC_FACTORY_ROUTES.factoryRuns, adminToken, { channelId: "e2e-factory", page: 1 }, (value) => {
      assert.ok(isSlpcFactoryRunPage(value), "factory run page has the contract shape");
      return value;
    });
    const old = await wire(
      SLPC_FACTORY_ROUTES.factory,
      adminToken,
      { channelId: "e2e-factory" },
      teamCapabilitiesForProtocol(TEAM_PROTOCOL_V10).filter((capability) => capability !== SLPC_FACTORY_CAPABILITY),
    );
    assert.equal(old.status, 400, JSON.stringify(old.body));
    return { member: 403, summary: summary.agentCount, withoutCapability: old.status };
  });

  await step("items: an admin makes and changes an item, and the names tell the two people apart", async () => {
    const local = await Effect.runPromise(
      current().board.apply({ kind: "create", type: "Task", title: "Local" }, "you"),
    );
    assert.ok(local.itemId);
    await ok(
      SLPC_BOARD_ROUTES.apply,
      adminToken,
      { kind: "update", itemId: local.itemId, title: "Shared" },
      decodeApplied,
    );
    const detail = await ok(SLPC_BOARD_ROUTES.item, adminToken, { itemId: local.itemId }, decodeDetail);
    assert.equal(detail.item.title, "Shared");
    assert.deepEqual(
      [...new Set(detail.activity.map((entry) => entry.actor))].sort(),
      [HOST_PERSON, ADMIN.username].sort(),
    );
    const page = await ok(SLPC_BOARD_ROUTES.items, adminToken, {}, guardedDecoder(isSlpcItemPage, "items"));
    assert.equal(page.total, 1);
    await ok(SLPC_BOARD_ROUTES.deleteItem, adminToken, { itemId: local.itemId }, decodeApplied);
    const gone = await wire(SLPC_BOARD_ROUTES.deleteItem, adminToken, { itemId: local.itemId });
    assert.equal(gone.status, 404, JSON.stringify(gone.body));
    return { actors: detail.activity.map((entry) => entry.actor), deletedAgain: gone.status };
  });

  await step("department: an admin makes a team, sends a goal and asks for changes under their own name", async () => {
    const roles: SlpcRole[] = ["supervisor", "lead", "peer", "qc"];
    const bots: { agentId: string; role: SlpcRole }[] = [];
    for (const role of roles) {
      const agent = await runCauseEffect(
        current().agents.createAgentProfile({ name: role, description: role, avatarSeed: role, avatarHue: null }),
      );
      bots.push({ agentId: agent.id, role });
    }
    const channelId = crypto.randomUUID();
    const save: ChannelCommand = {
      type: "save",
      operationId: crypto.randomUUID(),
      channelId,
      draft: {
        ...emptyChannelDraft(),
        name: "Launch",
        members: bots.map(({ agentId }) => ({ agentId })),
        leadAgentId: bots[1]?.agentId ?? null,
      },
    };
    const saved = await call("POST", CHANNEL_ROUTES.command, { token: adminToken, body: save });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    decodeChannel(saved.body);
    for (const bot of bots) await ok(SLPC_BOARD_ROUTES.setRole, adminToken, { channelId, ...bot }, decodeRoles);
    assert.deepEqual([...new Set(skillInstalls)], [channelId]);
    assert.equal((await ok(SLPC_BOARD_ROUTES.roles, adminToken, { channelId }, decodeRoles)).length, roles.length);
    const goal = await ok(SLPC_BOARD_ROUTES.newGoal, adminToken, { channelId, title: "Ship it" }, decodeApplied);
    assert.equal(goal.item?.goal, true);
    const overview = await ok(SLPC_BOARD_ROUTES.overview, adminToken, {}, guardedDecoder(isSlpcOverview, "overview"));
    assert.equal(overview.supervisorAgentId, bots[0]?.agentId);
    await ok(SLPC_BOARD_ROUTES.askForChanges, adminToken, { channelId, text: "Smaller steps" }, decodeApplied);
    const asked = current()
      .agents.channels.store.messages(channelId, undefined, 50)
      .find((entry) => entry.message.text === "Smaller steps");
    assert.equal(asked?.author.name, ADMIN.username);
    return { roles: roles.length, goal: goal.itemId, askedBy: asked?.author.name };
  });

  await step("switch: an admin reads and changes it", async () => {
    const decode = guardedDecoder(isSlpcBoardSettings, "settings");
    assert.equal((await ok(SLPC_BOARD_ROUTES.enabled, adminToken, {}, decode)).enabled, true);
    assert.equal((await ok(SLPC_BOARD_ROUTES.setEnabled, adminToken, { enabled: false }, decode)).enabled, false);
    return ok(SLPC_BOARD_ROUTES.setEnabled, adminToken, { enabled: true }, decode);
  });

  await step("event: an admin's socket hears slpc-board-changed and a member's socket does not", async () => {
    const admin = await openEvents(adminToken);
    const member = await openEvents(memberToken);
    const heard = nextMessage(admin.socket, slpcBoardEvent);
    const memberMarker = nextMessage(member.socket, (value) =>
      isRecord(value) && value.type === "vault-changed" ? value : null,
    );
    await ok(SLPC_BOARD_ROUTES.apply, adminToken, { kind: "create", type: "Task", title: "Heard" }, decodeApplied);
    await heard;
    current().agents.notifyVaultChanged();
    await memberMarker;
    assert.ok(!member.types.includes("slpc-board-changed"), JSON.stringify(member.types));
    return { member: member.types };
  });

  report.passed = true;
} finally {
  for (const socket of sockets) socket.close();
  await stopHost();
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, "report.json"), `${JSON.stringify(report, null, 2)}\n`);
  await rm(root, { recursive: true, force: true });
  process.stdout.write(`${report.passed ? "passed" : "FAILED"}: ${join(OUT, "report.json")}\n`);
}
