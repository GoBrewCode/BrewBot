import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AgentSummary } from "@brewbot/contracts/ipc";
import { createBrewBotLogger } from "@brewbot/logging";
import { Effect } from "effect";
import { BrewBotDatabase } from "../../../src/backend/brewbot-database";
import { ChannelImages } from "../../../src/backend/channels/channel-images";
import { ChannelService } from "../../../src/backend/channels/channel-service";
import { runCauseEffect } from "../../../src/backend/effect-boundary";
import { MailboxStore } from "../../../src/backend/mailbox/mailbox-store";
import { appendProjectRule } from "../../../src/backend/projects/project-rules";
import { ProjectStore } from "../../../src/backend/projects/project-store";
import { projectRulesStore } from "../../../src/main/projects/project-channel-port";

const logger = createBrewBotLogger("project-rules-guard-e2e");
const PERSON = { id: "member-e2e", name: "Owner" };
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
const agents = [lead];

const directory = await mkdtemp(join(tmpdir(), "openbot-project-rules-guard-"));
const database = new BrewBotDatabase(directory);
let service: ChannelService | null = null;
let passed = 0;

try {
  await Effect.runPromise(database.initialize());
  const projects = new ProjectStore(database.connection);
  const mailbox = new MailboxStore(directory, join(directory, "shared"), database);
  service = new ChannelService(database, mailbox, new ChannelImages(join(directory, "channel-images")), {
    agents: () => agents,
    failedOver: () => false,
    generate: () => Effect.never,
    schedule: () => {},
    interrupt: () => Effect.void,
    busy: () => false,
    changed: () => {},
    ownsProject: (channelId) => projects.get(channelId) !== null,
    error: (error) => {
      throw error;
    },
  });
  const channels = service;

  const createChannel = async (title: string, instructions: string): Promise<string> => {
    const channelId = randomUUID();
    await runCauseEffect(
      channels.command(
        {
          type: "save",
          operationId: randomUUID(),
          channelId,
          draft: {
            name: title.toLowerCase().replaceAll(" ", "-"),
            title,
            instructions,
            members: agents.map((item) => ({ agentId: item.id })),
            leadAgentId: lead.id,
          },
        },
        PERSON,
      ),
    );
    return channelId;
  };

  const makeProject = (channelId: string): void => {
    const stamp = "2027-01-02T00:00:00.000Z";
    projects.insert({
      channelId,
      rootPath: join(directory, channelId),
      mainBranch: "main",
      mode: "simple",
      testCommand: null,
      doneWhen: null,
      threadLimit: 4,
      models: { light: null, medium: null, heavy: null },
      createdAt: stamp,
      updatedAt: stamp,
    });
  };

  const instructionsOf = (channelId: string): string => channels.store.get(channelId).instructions;

  // Path 1: update_channel reaches the channel through agentSave.
  const agentUpdate = (channelId: string, instructions: string) =>
    runCauseEffect(
      channels.agentSave({ channelId, operationId: randomUUID(), agentId: lead.id, create: false }, (stored) => ({
        name: stored?.name ?? "",
        title: stored?.title ?? "",
        instructions,
        members: stored?.members ?? [],
        leadAgentId: stored?.leadAgentId ?? null,
      })),
    );

  // Path 2: channel_set_instructions reaches the channel through apply with the same agent actor.
  const agentSetInstructions = (channelId: string, instructions: string) => {
    const stored = channels.store.get(channelId);
    return runCauseEffect(
      channels.command(
        {
          type: "save",
          operationId: randomUUID(),
          channelId,
          draft: { ...stored, instructions },
          update: true,
        },
        channels.agentActor(lead.id),
      ),
    );
  };

  const normal = await createChannel("Normal room", "Old rules");
  await agentUpdate(normal, "Agent rules via update_channel");
  assert.equal(instructionsOf(normal), "Agent rules via update_channel");
  passed++;
  await agentSetInstructions(normal, "Agent rules via set_instructions");
  assert.equal(instructionsOf(normal), "Agent rules via set_instructions");
  passed++;

  const project = await createChannel("Project room", "Person rules");
  makeProject(project);
  await assert.rejects(agentUpdate(project, "Bot rewrite"), /Rules/);
  assert.equal(instructionsOf(project), "Person rules");
  passed++;
  await assert.rejects(agentSetInstructions(project, "Bot rewrite"), /Rules/);
  assert.equal(instructionsOf(project), "Person rules");
  passed++;

  // An agent may still change other fields of a project channel.
  await agentUpdate(project, "Person rules");
  const renamed = channels.store.get(project);
  await runCauseEffect(
    channels.agentSave(
      { channelId: project, operationId: randomUUID(), agentId: lead.id, create: false },
      (stored) => ({
        name: stored?.name ?? "",
        title: "Project room renamed",
        instructions: stored?.instructions ?? "",
        members: stored?.members ?? [],
        leadAgentId: stored?.leadAgentId ?? null,
      }),
    ),
  );
  assert.equal(channels.store.get(project).title, "Project room renamed");
  assert.equal(channels.store.get(project).instructions, renamed.instructions);
  passed++;

  const addRule = (channelId: string, rule: string) =>
    appendProjectRule(
      projectRulesStore(channels, () => PERSON),
      channelId,
      rule,
    );
  await addRule(project, "Always\nwrite a test");
  assert.equal(instructionsOf(project), "Person rules\nAlways write a test");
  passed++;
  await addRule(project, "Always write a test");
  assert.equal(instructionsOf(project), "Person rules\nAlways write a test");
  passed++;
  await assert.rejects(addRule(project, "x".repeat(2000)), /rules are full/);
  assert.equal(instructionsOf(project), "Person rules\nAlways write a test");
  passed++;

  // The person's own save in Rules still works on a project.
  await runCauseEffect(
    channels.command(
      {
        type: "save",
        operationId: randomUUID(),
        channelId: project,
        draft: { ...channels.store.get(project), instructions: "Person edits in Rules" },
        update: true,
      },
      PERSON,
    ),
  );
  assert.equal(instructionsOf(project), "Person edits in Rules");
  passed++;

  logger.info(`${passed} cases passed.`);
} finally {
  if (service) await Effect.runPromise(service.stop());
  database.close();
  await rm(directory, { recursive: true, force: true });
}
