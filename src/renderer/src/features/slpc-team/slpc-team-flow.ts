import type { SlpcTeamDefaults, SlpcTeamPending, SlpcTeamStep } from "@brewbot/contracts/ipc";

export interface SlpcTeamLoad {
  readonly defaults: SlpcTeamDefaults | null;
  readonly pending: SlpcTeamPending | null;
  readonly loadError: string | null;
}

export async function loadSlpcTeam(
  host: { defaults(): Promise<SlpcTeamDefaults>; pending(): Promise<SlpcTeamPending | null> },
  errorText: (error: unknown) => string,
): Promise<SlpcTeamLoad> {
  try {
    const [defaults, pending] = await Promise.all([host.defaults(), host.pending()]);
    return { defaults, pending, loadError: null };
  } catch (error) {
    return { defaults: null, pending: null, loadError: errorText(error) };
  }
}

export function createProgressRefresh(
  read: () => Promise<SlpcTeamPending | null>,
  apply: (done: readonly SlpcTeamStep[]) => void,
): (teamId: string) => Promise<void> {
  let latest = 0;
  return async (teamId) => {
    const request = ++latest;
    const pending = await read();
    if (request === latest && pending?.teamId === teamId) apply(pending.done);
  };
}

export function openCreatedGroup(
  channelId: string,
  navigate: { showAgents(): void; open(channelId: string): unknown },
): void {
  navigate.showAgents();
  void navigate.open(channelId);
}
