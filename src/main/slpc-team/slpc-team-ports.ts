import {
  type AgentModelOption,
  type AgentProviderId,
  type AgentStatus,
  type AgentSummary,
  agentProviderDescriptor,
  type ChannelCommand,
  type CreateAgentInput,
  type SlpcRole,
} from "@brewbot/contracts/ipc";
import { Effect } from "effect";
import type { ChannelActor } from "../../backend/channel-service";
import type { SlpcBoardOperations } from "../../backend/slpc-board/slpc-board-handle";
import type { SlpcTeamPorts, SlpcTeamProfileInput, SlpcTeamRecordStore } from "./slpc-team-service";

export interface SlpcTeamWiring {
  readonly agents: {
    listAgents(): readonly AgentSummary[];
    createAgentProfile(
      input: Omit<CreateAgentInput, "initialMessage"> & { title?: string },
    ): Effect.Effect<AgentSummary, unknown>;
  };
  readonly channels: {
    exists(channelId: string): boolean;
    command(command: ChannelCommand, actor: ChannelActor): Effect.Effect<unknown, unknown>;
  };
  readonly actor: () => ChannelActor;
  readonly plugins: {
    revision(pluginId: string): Effect.Effect<number, unknown>;
    install(channelId: string, pluginId: string, revision: number): Effect.Effect<void, unknown>;
  };
  readonly board: Pick<SlpcBoardOperations, "settings" | "setSettings" | "roles" | "setRole" | "items" | "newGoal">;
  readonly providers: {
    status(): AgentStatus;
    preferred(): AgentProviderId;
    models(): readonly AgentModelOption[];
  };
}

const LOCAL_ACTOR = "you";

export function slpcTeamPorts(wiring: SlpcTeamWiring, record: SlpcTeamRecordStore): SlpcTeamPorts {
  const run = <A>(effect: Effect.Effect<A, unknown>): Promise<A> => Effect.runPromise(effect);
  return {
    agents: {
      list: () =>
        wiring.agents.listAgents().map((agent) => ({ id: agent.id, name: agent.name, avatarSeed: agent.avatarSeed })),
      createProfile: async (input: SlpcTeamProfileInput) => {
        const created = await run(
          wiring.agents.createAgentProfile({
            name: input.name,
            title: input.title,
            description: input.description,
            avatarSeed: input.avatarSeed,
            avatarHue: null,
            provider: input.provider,
            model: input.model,
            ...(input.providerAccountId ? { providerAccountId: input.providerAccountId } : {}),
          }),
        );
        return { id: created.id };
      },
    },
    channels: {
      exists: (channelId) => wiring.channels.exists(channelId),
      save: async (input) => {
        await run(
          wiring.channels.command(
            {
              type: "save",
              operationId: input.operationId,
              channelId: input.channelId,
              draft: {
                name: input.name,
                title: input.name,
                instructions: "",
                members: input.members.map((agentId) => ({ agentId })),
                leadAgentId: input.leadAgentId,
              },
            },
            wiring.actor(),
          ),
        );
      },
    },
    board: {
      enabled: async () => (await run(wiring.board.settings())).enabled,
      enable: async () => {
        await run(wiring.board.setSettings({ enabled: true }));
      },
      roles: async (channelId) => run(wiring.board.roles(channelId)),
      setRole: async (channelId, agentId, role: SlpcRole) => {
        await run(wiring.board.setRole({ channelId, agentId, role }));
      },
      goals: async (channelId) => {
        const page = await run(wiring.board.items({ filter: { channelId } }));
        return page.items.map((item) => ({ id: item.id, title: item.title }));
      },
      newGoal: async (channelId, title, description) => {
        const result = await run(wiring.board.newGoal({ channelId, title, description }, LOCAL_ACTOR));
        if (result.itemId === null) throw new Error("The SLPC board did not return the goal.");
        return result.itemId;
      },
    },
    plugins: {
      install: async (channelId, pluginId) => {
        const revision = await run(wiring.plugins.revision(pluginId));
        await run(wiring.plugins.install(channelId, pluginId, revision));
        return [];
      },
    },
    providers: {
      signedIn: () =>
        (wiring.providers.status().providers ?? [])
          .filter((provider) => provider.state === "available")
          .map((provider) => provider.id),
      preferred: () => wiring.providers.preferred(),
      models: () => wiring.providers.models().map((model) => ({ provider: model.provider, id: model.id })),
      defaultModel: (provider) => agentProviderDescriptor(provider).defaultModel,
    },
    record,
  };
}
