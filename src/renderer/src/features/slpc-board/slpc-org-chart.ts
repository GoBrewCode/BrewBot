import type { SlpcRole } from "@brewbot/contracts/ipc";
import type { SlpcDepartment } from "@brewbot/ui/features/slpc-board/SlpcOrgChart";
import type { SlpcGroupChoice } from "@brewbot/ui/features/slpc-board/slpc-board-model";
import { createEffect, createSignal } from "solid-js";
import type { SlpcBoardHost } from "./slpc-board-port";

type OrgHost = Pick<SlpcBoardHost, "roles" | "setRole" | "items" | "onChanged">;

export function createSlpcOrgChart(input: {
  host: OrgHost;
  groups: () => readonly SlpcGroupChoice[];
  active: () => boolean;
  join: (channelId: string, agentId: string) => Promise<boolean>;
}) {
  const [departments, setDepartments] = createSignal<readonly SlpcDepartment[]>([]);
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal<unknown>();
  const [readError, setReadError] = createSignal<unknown>();
  let generation = 0;

  async function openItems(channelId: string): Promise<Record<string, number>> {
    const pages = await Promise.all(
      (["Active", "Blocked"] as const).map((state) => input.host.items({ filter: { channelId, state }, page: 1 })),
    );
    const counts: Record<string, number> = {};
    for (const { assigneeAgentId } of pages.flatMap((page) => page.items))
      if (assigneeAgentId !== null) counts[assigneeAgentId] = (counts[assigneeAgentId] ?? 0) + 1;
    return counts;
  }

  async function read(groups: readonly SlpcGroupChoice[]): Promise<void> {
    generation += 1;
    const request = generation;
    try {
      const next = await Promise.all(
        groups.map(async ({ id, name, memberIds }) => ({
          id,
          name,
          memberIds: memberIds ?? [],
          roles: await input.host.roles(id),
          openItems: await openItems(id),
        })),
      );
      if (request !== generation) return;
      setDepartments(next);
      setReadError(undefined);
    } catch (caught) {
      if (request === generation) setReadError(caught);
    }
  }

  createEffect(
    () => (input.active() ? input.groups().filter((group) => group.memberIds !== undefined) : null),
    (groups) => {
      if (groups === null) return;
      void read(groups);
      const stop = input.host.onChanged(() => void read(groups));
      return () => {
        generation += 1;
        stop();
      };
    },
  );

  async function change(work: () => Promise<void>): Promise<void> {
    if (busy()) return;
    setBusy(true);
    setError(undefined);
    try {
      await work();
    } catch (caught) {
      setError(caught);
    } finally {
      setBusy(false);
      void read(input.groups().filter((group) => group.memberIds !== undefined));
    }
  }

  async function lead(agentId: string, targets: readonly SlpcDepartment[]): Promise<void> {
    for (const department of targets) {
      if (department.memberIds.includes(agentId)) continue;
      if (!(await input.join(department.id, agentId))) throw new Error("error.slpc.supervisor");
    }
    for (const department of targets)
      await input.host.setRole({ channelId: department.id, agentId, role: "supervisor" });
  }

  const withTeam = (channelId?: string) =>
    departments().filter((department) => department.roles.length > 0 || department.id === channelId);

  return {
    departments,
    busy,
    error: () => error() ?? readError(),
    setSupervisor: (agentId: string) => change(() => lead(agentId, withTeam())),
    setRole: (channelId: string, agentId: string, role: SlpcRole | null) =>
      change(async () => {
        if (role === "supervisor") await lead(agentId, withTeam(channelId));
        else await input.host.setRole({ channelId, agentId, role });
      }),
  };
}
