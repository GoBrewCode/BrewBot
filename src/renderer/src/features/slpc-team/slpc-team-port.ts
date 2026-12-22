import type { SlpcTeamCreateInput, SlpcTeamDefaults, SlpcTeamPending, SlpcTeamResult } from "@brewbot/contracts/ipc";

export interface SlpcTeamHost {
  defaults(): Promise<SlpcTeamDefaults>;
  pending(): Promise<SlpcTeamPending | null>;
  create(input: SlpcTeamCreateInput): Promise<SlpcTeamResult>;
  discard(teamId: string): Promise<void>;
}

export function desktopSlpcTeamHost(serverId: string): SlpcTeamHost {
  const api = () => window.brewbot.slpcTeam;
  return {
    defaults: () => api().defaults(serverId),
    pending: () => api().pending(serverId),
    create: (input) => api().create(input, serverId),
    discard: (teamId) => api().discard({ teamId }, serverId),
  };
}
