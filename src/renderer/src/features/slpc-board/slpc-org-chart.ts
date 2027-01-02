import { missingSlpcRoles, type SlpcCompanyRole, type SlpcRole } from "@brewbot/contracts/ipc";
import { type SlpcDepartment, slpcCompanyHolder } from "@brewbot/ui/features/slpc-board/SlpcOrgChart";
import type { SlpcGroupChoice } from "@brewbot/ui/features/slpc-board/slpc-board-model";
import { createEffect, createSignal, untrack } from "solid-js";
import type { SlpcBoardHost } from "./slpc-board-port";
import { defaultChief } from "./slpc-company";

type OrgHost = Pick<SlpcBoardHost, "overview" | "roles" | "setRole" | "items" | "onChanged">;

const lastDepartments = new WeakMap<OrgHost, readonly SlpcDepartment[]>();

export function createSlpcOrgChart(input: {
  host: OrgHost;
  groups: () => readonly SlpcGroupChoice[];
  agents: () => readonly { id: string; title?: string | undefined }[];
  active: () => boolean;
  join: (channelId: string, agentId: string, member?: boolean) => Promise<boolean>;
  createBot: (role: SlpcCompanyRole) => Promise<string>;
  /** Puts the bot in the channels outside `groups` that hold the role. Without it the role cannot move. */
  appointElsewhere?: (role: SlpcCompanyRole, agentId: string) => Promise<boolean>;
}) {
  const known = untrack(() => {
    const ids = new Set(input.groups().map((group) => group.id));
    return lastDepartments.get(input.host)?.filter((department) => ids.has(department.id));
  });
  const [departments, setDepartments] = createSignal<readonly SlpcDepartment[]>(known ?? []);
  const [loaded, setLoaded] = createSignal(known !== undefined);
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal<unknown>();
  const [readError, setReadError] = createSignal<unknown>();
  let generation = 0;
  let chiefChecked = false;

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
      const { departments: counts } = await input.host.overview();
      const previous = untrack(() => departments());
      const next = await Promise.all(
        groups.map(async ({ id, name, memberIds, mode }) => {
          const before = previous.find((department) => department.id === id);
          const roles = await input.host.roles(id);
          const lead = roles.find((entry) => entry.role === "lead")?.agentId ?? null;
          const hadLead = before?.roles.some((entry) => entry.role === "lead") ?? false;
          return {
            id,
            name,
            mode,
            memberIds: memberIds ?? [],
            roles,
            openItems: await openItems(id),
            counts: counts.find((entry) => entry.channelId === id),
            // A lead swap shows until the next read clears it (R-ORG-02 of #60).
            leadChanged:
              hadLead && lead !== null && before?.roles.find((entry) => entry.role === "lead")?.agentId !== lead,
          };
        }),
      );
      if (request !== generation) return;
      lastDepartments.set(input.host, next);
      setDepartments(next);
      setLoaded(true);
      setReadError(undefined);
      void ensureChief(next);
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

  async function appoint(role: SlpcCompanyRole, agentId: string, targets: readonly SlpcDepartment[]): Promise<void> {
    if ((await input.appointElsewhere?.(role, agentId)) === false) throw new Error("error.slpc.supervisor");
    for (const department of targets) {
      if (department.memberIds.includes(agentId)) continue;
      if (!(await input.join(department.id, agentId))) throw new Error("error.slpc.supervisor");
    }
    for (const department of targets) await input.host.setRole({ channelId: department.id, agentId, role });
  }

  async function ensureChief(all: readonly SlpcDepartment[]): Promise<void> {
    const teams = all.filter((department) => department.roles.length > 0);
    if (chiefChecked || busy() || input.agents().length === 0) return;
    if (teams.every((department) => department.roles.some((entry) => entry.role === "chief"))) return;
    chiefChecked = true;
    await change(async () => {
      const chief =
        slpcCompanyHolder(teams, "chief") ?? defaultChief(input.agents())?.id ?? (await input.createBot("chief"));
      await appoint("chief", chief, teams);
    });
  }

  // A project without an SLPC team still stands under the chief, but has no seat for a supervisor.
  const withTeam = (role: SlpcCompanyRole, channelId?: string) =>
    departments().filter(
      (department) =>
        department.id === channelId ||
        (role === "chief" && (department.mode !== undefined || department.roles.length > 0)) ||
        department.roles.some((entry) => entry.role !== "chief"),
    );

  return {
    departments,
    loaded,
    busy,
    error: () => error() ?? readError(),
    setCompany: (role: SlpcCompanyRole, agentId: string) => change(() => appoint(role, agentId, withTeam(role))),
    setMember: (channelId: string, agentId: string, member: boolean) =>
      change(async () => {
        const department = departments().find((entry) => entry.id === channelId);
        const roles = department?.roles ?? [];
        if (!(await input.join(channelId, agentId, member))) throw new Error("error.slpc.invalid");
        if (!member) return;
        if (department?.mode === "simple") {
          if (!roles.some((entry) => entry.role === "lead"))
            await input.host.setRole({ channelId, agentId, role: "lead" });
          return;
        }
        if (roles.length === 0) return;
        const role = missingSlpcRoles(roles).find((entry) => entry !== "supervisor") ?? "peer";
        await input.host.setRole({ channelId, agentId, role });
      }),
    setRole: (channelId: string, agentId: string, role: SlpcRole | null) =>
      change(async () => {
        if (role === "supervisor" || role === "chief") await appoint(role, agentId, withTeam(role, channelId));
        else await input.host.setRole({ channelId, agentId, role });
      }),
  };
}
