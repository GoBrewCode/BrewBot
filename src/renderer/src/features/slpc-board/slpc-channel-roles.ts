import type { Channel, ChannelDraft, SlpcChannelRole, SlpcRole } from "@brewbot/contracts/ipc";
import { createEffect, createSignal } from "solid-js";
import { channelDraftOf, toggleChannelMember } from "../channels/channels-draft";
import type { SlpcBoardHost } from "./slpc-board-port";

type RoleHost = Pick<SlpcBoardHost, "roles" | "setRole" | "onChanged">;

export function createSlpcChannelRoles(host: () => RoleHost | undefined, channelId: () => string | undefined) {
  const [roles, setRoles] = createSignal<readonly SlpcChannelRole[]>([]);
  const [loaded, setLoaded] = createSignal(false);
  let generation = 0;
  createEffect(
    () => [host(), channelId()] as const,
    ([current, channel]) => {
      generation += 1;
      setRoles([]);
      setLoaded(false);
      if (!current || !channel) return;
      const read = () => {
        const request = generation;
        current.roles(channel).then(
          (next) => {
            if (request === generation) {
              setRoles(next);
              setLoaded(true);
            }
          },
          () => undefined,
        );
      };
      read();
      const stop = current.onChanged(read);
      return () => {
        generation += 1;
        stop();
      };
    },
  );
  return {
    roles,
    loaded,
    roleOf: (agentId: string): SlpcRole | null => roles().find((entry) => entry.agentId === agentId)?.role ?? null,
    async setRole(agentId: string, role: SlpcRole | null): Promise<void> {
      const current = host();
      const channel = channelId();
      if (!current || !channel) return;
      setRoles((list) => {
        const rest = list.filter((entry) => entry.agentId !== agentId);
        return role === null ? rest : [...rest, { agentId, role }];
      });
      try {
        setRoles(await current.setRole({ channelId: channel, agentId, role }));
      } catch (error) {
        setRoles(await current.roles(channel));
        throw error;
      }
    },
  };
}

export async function joinSupervisorChannels(input: {
  agentId: string;
  channels: readonly Channel[];
  exceptChannelId: string;
  roles: (channelId: string) => Promise<readonly SlpcChannelRole[]>;
  save: (channelId: string, draft: ChannelDraft) => Promise<boolean>;
}): Promise<boolean> {
  for (const channel of input.channels) {
    if (channel.id === input.exceptChannelId || channel.archived) continue;
    if (channel.members.some((member) => member.agentId === input.agentId)) continue;
    const roles = await input.roles(channel.id);
    if (!roles.some((entry) => entry.role === "supervisor")) continue;
    const draft = channelDraftOf(channel);
    toggleChannelMember(draft, input.agentId, true);
    if (!(await input.save(channel.id, draft))) return false;
  }
  return true;
}
