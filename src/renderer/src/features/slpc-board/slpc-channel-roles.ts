import type { Channel, ChannelDraft, SlpcChannelRole, SlpcRole } from "@brewbot/contracts/ipc";
import { createEffect, createSignal } from "solid-js";
import { channelDraftOf, toggleChannelMember } from "../channels/channels-draft";
import type { SlpcBoardHost } from "./slpc-board-port";

type RoleHost = Pick<SlpcBoardHost, "roles" | "setRole" | "onChanged">;

export function createSlpcChannelRoles(host: () => RoleHost | undefined, channelId: () => string | undefined) {
  const [roles, setRoles] = createSignal<readonly SlpcChannelRole[]>([]);
  const [loaded, setLoaded] = createSignal(false);
  // Choices that are not saved yet. They hide the saved role, also from a read that arrives during the save.
  const [pending, setPending] = createSignal<ReadonlyMap<string, { role: SlpcRole | null }>>(new Map());
  let generation = 0;
  createEffect(
    () => [host(), channelId()] as const,
    ([current, channel]) => {
      generation += 1;
      setRoles([]);
      setLoaded(false);
      setPending(new Map());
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
    roleOf: (agentId: string): SlpcRole | null => {
      const choice = pending().get(agentId);
      return choice ? choice.role : (roles().find((entry) => entry.agentId === agentId)?.role ?? null);
    },
    /** Returns false when `prepare` refuses the choice. The saved role is then shown again. */
    async setRole(agentId: string, role: SlpcRole | null, prepare?: () => Promise<boolean>): Promise<boolean> {
      const current = host();
      const channel = channelId();
      if (!current || !channel) return true;
      const request = generation;
      const choice = { role };
      setPending((map) => new Map(map).set(agentId, choice));
      try {
        if (prepare && !(await prepare())) return false;
        const next = await current.setRole({ channelId: channel, agentId, role });
        if (request === generation) setRoles(next);
        return true;
      } catch (error) {
        const next = await current.roles(channel).catch(() => null);
        if (next && request === generation) setRoles(next);
        throw error;
      } finally {
        setPending((map) => {
          if (map.get(agentId) !== choice) return map;
          const rest = new Map(map);
          rest.delete(agentId);
          return rest;
        });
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
