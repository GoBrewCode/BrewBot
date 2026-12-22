import type { SlpcChannelRole, SlpcRole } from "@brewbot/contracts/ipc";
import { createEffect, createSignal } from "solid-js";
import type { SlpcBoardHost } from "./slpc-board-port";

type RoleHost = Pick<SlpcBoardHost, "roles" | "setRole" | "onChanged">;

export function createSlpcChannelRoles(host: () => RoleHost | undefined, channelId: () => string | undefined) {
  const [roles, setRoles] = createSignal<readonly SlpcChannelRole[]>([]);
  let generation = 0;
  createEffect(
    () => [host(), channelId()] as const,
    ([current, channel]) => {
      generation += 1;
      setRoles([]);
      if (!current || !channel) return;
      const read = () => {
        const request = generation;
        current.roles(channel).then(
          (next) => {
            if (request === generation) setRoles(next);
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
    roleOf: (agentId: string): SlpcRole | null => roles().find((entry) => entry.agentId === agentId)?.role ?? null,
    async setRole(agentId: string, role: SlpcRole | null): Promise<void> {
      const current = host();
      const channel = channelId();
      if (!current || !channel) return;
      await current.setRole({ channelId: channel, agentId, role });
      const next = await current.roles(channel);
      setRoles(next);
    },
  };
}
