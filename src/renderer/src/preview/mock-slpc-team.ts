import type { BrewBotDesktopApi, SlpcRole, SlpcTeamDefaults } from "@brewbot/contracts/ipc";

const DEMO_SEATS: SlpcTeamDefaults = {
  provider: "claude",
  seats: {
    supervisor: { provider: "claude", model: "claude-opus-5-6" },
    lead: { provider: "claude", model: "claude-opus-5-6" },
    peer: { provider: "claude", model: "claude-haiku-5-5" },
    qc: { provider: "claude", model: "claude-haiku-5-5" },
  },
};

export function mockSlpcTeam(): BrewBotDesktopApi["slpcTeam"] {
  let pending: { teamId: string; name: string; done: never[] } | null = null;
  return {
    defaults: async () => DEMO_SEATS,
    pending: async () => pending,
    create: async (input) => {
      const agentIds: Record<SlpcRole, string> = {
        supervisor: "preview-supervisor",
        lead: "preview-lead",
        peer: "preview-peer",
        qc: "preview-qc",
      };
      pending = null;
      return { channelId: input.teamId, agentIds, pluginFailures: [], goalItemId: input.goal ? 1 : null };
    },
    discard: async (input) => {
      if (pending?.teamId === input.teamId) pending = null;
    },
  };
}
