import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { AgentSummary, ChannelCommand } from "@brewbot/contracts/ipc";
import { isDynamicRecord } from "@brewbot/contracts/runtime-values";
import { Effect } from "effect";
import { BrewBotDatabase } from "../../../src/backend/brewbot-database";
import { ChannelImages } from "../../../src/backend/channels/channel-images";
import { ChannelService } from "../../../src/backend/channels/channel-service";
import { runCauseEffect } from "../../../src/backend/effect-boundary";
import { MailboxStore } from "../../../src/backend/mailbox/mailbox-store";

const OUT = resolve(import.meta.dirname, "../../../.brewbot-build/channel-computer-requester-e2e");
const ALICE = { id: "member-alice", name: "Alice" };
const BOB = { id: "member-bob", name: "Bob" };
const WAIT_MS = 5_000;

interface CaseReport {
  name: string;
  expected: string | null;
  beforeTurn: string | null;
  inTurn: string | null;
}

const report: { cases: CaseReport[]; passed: boolean; failure?: string } = { cases: [], passed: false };

const agent = (id: string, name: string): AgentSummary => ({
  id,
  name,
  title: "",
  description: "",
  notifications: false,
  provider: "codex",
  model: "gpt-5.5",
  reasoningEffort: "xhigh",
  threadId: null,
  workspacePath: "/workspace",
  preview: "",
  updatedAt: null,
  avatarSeed: id,
  avatarHue: null,
  avatarUrl: null,
});
const lead = agent("agent-lead", "Lead");
const writer = agent("agent-writer", "Writer");
const agents = [lead, writer];

const directory = await mkdtemp(join(tmpdir(), "openbot-channel-computer-requester-"));
const database = new BrewBotDatabase(directory);
let channels: ChannelService | null = null;

async function until<T>(read: () => T | undefined, what: string): Promise<T> {
  const deadline = Date.now() + WAIT_MS;
  for (;;) {
    const value = read();
    if (value !== undefined) return value;
    if (Date.now() > deadline) throw new Error(`Timed out: ${what}`);
    await new Promise((done) => setImmediate(done));
  }
}

try {
  await Effect.runPromise(database.initialize());
  const mailbox = new MailboxStore(directory, join(directory, "shared"), database);
  const service = new ChannelService(database, mailbox, new ChannelImages(join(directory, "channel-images")), {
    agents: () => agents,
    generate: () => Effect.never,
    schedule: () => {},
    interrupt: () => Effect.void,
    busy: () => false,
    changed: () => {},
    error: (error) => {
      throw error;
    },
  });
  channels = service;
  const command = (value: ChannelCommand, actor = ALICE) => runCauseEffect(service.command(value, actor));

  const newChannel = async () => {
    const channelId = randomUUID();
    await command({
      type: "save",
      operationId: randomUUID(),
      channelId,
      draft: {
        name: "Team",
        title: "Computer requester",
        instructions: "",
        members: agents.map((item) => ({ agentId: item.id })),
        leadAgentId: lead.id,
      },
    });
    const send = (actor: typeof ALICE, text: string, replyToMessageId: string | null = null) =>
      command(
        {
          type: "send",
          operationId: randomUUID(),
          channelId,
          text,
          recipientAgentId: lead.id,
          replyToMessageId,
          attachmentDraftIds: [],
        },
        actor,
      );
    const start = async (agentId: string) => {
      const assignment = await until(
        () =>
          service.store
            .assignments(channelId)
            .find((item) => item.agentId === agentId && item.deliveryId && !item.turnId),
        `a channel turn for ${agentId}`,
      );
      const { deliveryId, requestMessageId } = assignment;
      assert.ok(deliveryId);
      assert.ok(requestMessageId);
      const delivery = mailbox.getDelivery(deliveryId);
      assert.ok(delivery);
      const packet = await runCauseEffect(service.prepare(delivery));
      assert.ok(packet);
      const beforeTurn = service.deliveryRequesterId(deliveryId);
      const turnId = randomUUID();
      await Effect.runPromise(mailbox.markStarting(deliveryId));
      await Effect.runPromise(mailbox.markRunning(deliveryId, turnId));
      await runCauseEffect(service.accepted(deliveryId, packet.threadId, turnId));
      const requester = () => runCauseEffect(service.computerRequesterId(channelId, agentId, turnId));
      const finish = async (text: string) => {
        const result = await runCauseEffect(
          service.tool(channelId, agentId, turnId, randomUUID(), "channel_result", { text }),
        );
        assert.ok(isDynamicRecord(result) && result.accepted === true);
        await Effect.runPromise(mailbox.markTerminal(deliveryId, "completed"));
        await runCauseEffect(service.settleAgentDeliveries(agentId));
      };
      const assign = async (task: string) => {
        const result = await runCauseEffect(
          service.tool(channelId, agentId, turnId, randomUUID(), "channel_assign", {
            recipientAgentId: writer.id,
            task,
            expectedResult: "The folder names.",
            sourceMessageIds: [requestMessageId],
          }),
        );
        assert.ok(isDynamicRecord(result));
        assert.equal(result.accepted, true, JSON.stringify(result));
        await Effect.runPromise(mailbox.markTerminal(deliveryId, "completed"));
        await runCauseEffect(service.settleAgentDeliveries(agentId));
      };
      return { requestMessageId, turnId, beforeTurn, requester, finish, assign };
    };
    return { channelId, send, start };
  };
  type Turn = Awaited<ReturnType<Awaited<ReturnType<typeof newChannel>>["start"]>>;
  const expect = async (name: string, turn: Turn, expected: string | null) => {
    const inTurn = await turn.requester();
    report.cases.push({ name, expected, beforeTurn: turn.beforeTurn, inTurn });
    assert.equal(turn.beforeTurn, expected, `${name}: before the turn`);
    assert.equal(inTurn, expected, `${name}: in the turn`);
  };

  const one = await newChannel();
  await one.send(ALICE, "List the folders on my computer.");
  const first = await one.start(lead.id);
  await expect("the request of one person", first, ALICE.id);
  await assert.rejects(runCauseEffect(service.computerRequesterId(one.channelId, writer.id, first.turnId)));
  await assert.rejects(runCauseEffect(service.computerRequesterId(one.channelId, lead.id, randomUUID())));
  await first.assign("List the folders.");
  const part = await one.start(writer.id);
  await expect("a part that the lead gives to another agent", part, ALICE.id);
  await part.finish("Two folders.");
  const combined = await one.start(lead.id);
  await expect("the turn of the lead after that part", combined, ALICE.id);
  await combined.finish("Two folders.");

  const shared = await newChannel();
  await shared.send(ALICE, "List the folders on my computer.");
  const running = await shared.start(lead.id);
  assert.equal(await running.requester(), ALICE.id);
  await shared.send(BOB, "Also delete them.", running.requestMessageId);
  report.cases.push({
    name: "a second person changes the running request",
    expected: null,
    beforeTurn: null,
    inTurn: await running.requester().catch(() => null),
  });
  assert.equal(report.cases.at(-1)?.inTurn, null);
  await Effect.runPromise(
    mailbox.markTerminal(
      service.store.assignments(shared.channelId).find((item) => item.turnId === running.turnId)?.deliveryId ?? "",
      "completed",
    ),
  );
  await runCauseEffect(service.settleAgentDeliveries(lead.id));
  const both = await shared.start(lead.id);
  await expect("the next turn of a request of two people", both, null);
  await both.finish("Done.");

  const separate = await newChannel();
  await separate.send(ALICE, "List the folders on my computer.");
  await (await separate.start(lead.id)).finish("Done.");
  await separate.send(BOB, "Write a short poem.");
  const other = await separate.start(lead.id);
  await expect("a new request of another person", other, BOB.id);
  await other.finish("Done.");

  const routine = await newChannel();
  await command({
    type: "request",
    operationId: randomUUID(),
    channelId: routine.channelId,
    requestMessageId: randomUUID(),
    recipientAgentId: lead.id,
    text: "List the folders.",
    origin: { kind: "routine", routineId: "routine-1", routineName: "Daily", runId: randomUUID() },
  });
  await expect("a routine or board request", await routine.start(lead.id), null);

  const handoff = await newChannel();
  await runCauseEffect(
    service.handoff({
      operationId: randomUUID(),
      channelId: handoff.channelId,
      senderAgentId: lead.id,
      text: "List the folders.",
      recipientAgentIds: [writer.id],
      sourcePaths: [],
    }),
  );
  await expect("a request that an agent starts", await handoff.start(writer.id), null);
  assert.equal(service.deliveryRequesterId("unknown"), null);
  report.passed = true;
} catch (error) {
  report.failure = error instanceof Error ? (error.stack ?? error.message) : String(error);
  process.exitCode = 1;
} finally {
  if (channels) await Effect.runPromise(channels.stop());
  database.close();
  await rm(directory, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, "report.json"), `${JSON.stringify(report, null, 2)}\n`);
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
}
