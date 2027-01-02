import { randomUUID } from "node:crypto";
import type { ChannelCommand } from "@brewbot/contracts/ipc";
import type { ChannelActor, ChannelService } from "../../backend/channels/channel-service";
import { runCauseEffect } from "../../backend/effect-boundary";
import type { ProjectRulesStore } from "../../backend/projects/project-rules";
import type { ProjectChannelPort } from "../../backend/projects/project-service";

export function projectChannelPort(channels: ChannelService, actor: () => ChannelActor): ProjectChannelPort {
  const run = (command: ChannelCommand) => runCauseEffect(channels.command(command, actor())).then(() => undefined);
  return {
    exists: (channelId) => channels.store.exists(channelId),
    channel: (channelId) => {
      if (!channels.store.exists(channelId)) return null;
      const channel = channels.store.get(channelId);
      return { name: channel.name, archived: channel.archived === true };
    },
    folders: (channelId) => channels.store.get(channelId).folders ?? [],
    setFolders: (channelId, folders) => runCauseEffect(channels.setFolders(channelId, folders)).then(() => undefined),
    create: (channelId, input) =>
      run({
        type: "save",
        operationId: randomUUID(),
        channelId,
        draft: {
          name: input.name,
          title: "",
          instructions: "",
          members: input.memberAgentIds.map((agentId) => ({ agentId })),
          leadAgentId: input.leadAgentId,
        },
      }),
    archive: (channelId) => run({ type: "archive", operationId: randomUUID(), channelId }),
    restore: (channelId) => run({ type: "restore", operationId: randomUUID(), channelId }),
    remove: (channelId) => runCauseEffect(channels.deleteChannel(channelId)),
    clearInstructions: (channelId) => {
      const channel = channels.store.get(channelId);
      return run({
        type: "save",
        operationId: randomUUID(),
        channelId,
        draft: {
          name: channel.name,
          title: channel.title,
          instructions: "",
          members: channel.members,
          leadAgentId: channel.leadAgentId,
        },
        update: true,
      });
    },
  };
}

export function projectRulesStore(channels: ChannelService, actor: () => ChannelActor): ProjectRulesStore {
  return {
    instructions: (channelId) => channels.store.get(channelId).instructions,
    save: async (channelId, instructions) => {
      const channel = channels.store.get(channelId);
      await runCauseEffect(
        channels.command(
          {
            type: "save",
            operationId: randomUUID(),
            channelId,
            draft: {
              name: channel.name,
              title: channel.title,
              instructions,
              members: channel.members,
              leadAgentId: channel.leadAgentId,
            },
            update: true,
          },
          actor(),
        ),
      );
    },
  };
}
