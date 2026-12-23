import type {
  BrewBotDesktopApi,
  MediaApprovalCreditsSetting,
  MediaApprovalCreditsUpdate,
} from "@brewbot/contracts/ipc";
import { createStore } from "solid-js";

export type HostMediaApprovalCreditsCalls = Pick<
  BrewBotDesktopApi["hostAdmin"],
  "getMediaApprovalCredits" | "setMediaApprovalCredits"
>;

const [settings, setSettings] = createStore<Record<string, MediaApprovalCreditsSetting>>({});

function keep(serverId: string, next: MediaApprovalCreditsSetting): MediaApprovalCreditsSetting {
  setSettings((draft) => {
    draft[serverId] = next;
  });
  return next;
}

export function mediaApprovalCredits(serverId: string): MediaApprovalCreditsSetting | undefined {
  return settings[serverId];
}

export function adoptMediaApprovalCredits(serverId: string, update: MediaApprovalCreditsUpdate): void {
  const current = settings[serverId];
  if (current) keep(serverId, { ...current, ...update });
}

export function forgetMediaApprovalCredits(serverId: string): void {
  setSettings((draft) => {
    delete draft[serverId];
  });
}

export function adoptCreditAsksMuted(serverId: string, muted: boolean): void {
  adoptMediaApprovalCredits(serverId, { askWhenBlocked: !muted });
}

export async function loadMediaApprovalCredits(
  serverId: string,
  calls: HostMediaApprovalCreditsCalls,
): Promise<MediaApprovalCreditsSetting> {
  return keep(serverId, await calls.getMediaApprovalCredits(serverId));
}

export async function saveMediaApprovalCredits(
  serverId: string,
  update: MediaApprovalCreditsUpdate,
  calls: HostMediaApprovalCreditsCalls,
): Promise<MediaApprovalCreditsSetting> {
  const current = settings[serverId];
  const before = current ? { ...current } : undefined;
  if (before) keep(serverId, { ...before, ...update });
  try {
    return keep(serverId, await calls.setMediaApprovalCredits(update, serverId));
  } catch (error) {
    if (before) keep(serverId, before);
    throw error;
  }
}
