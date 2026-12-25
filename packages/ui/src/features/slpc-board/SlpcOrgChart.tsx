import type { SlpcChannelRole, SlpcRole } from "@brewbot/contracts/ipc";
import { Badge, Button, NativeSelect, TriangleAlert } from "@brewbot/ui";
import { AgentAvatar } from "@brewbot/ui/features/agents/AgentAvatar";
import { useText } from "@brewbot/ui/text";
import { For, Show } from "solid-js";
import { SlpcRoleSelect } from "./SlpcRoleSelect";
import type { SlpcBoardAgent } from "./slpc-board-model";

export interface SlpcDepartment {
  id: string;
  name: string;
  memberIds: readonly string[];
  roles: readonly SlpcChannelRole[];
  openItems?: Readonly<Record<string, number>>;
}

const MISSING = [
  ["lead", "slpcBoard.team.noLead"],
  ["peer", "slpcBoard.team.noPeer"],
  ["qc", "slpcBoard.team.noQc"],
] as const;

export function slpcSupervisorOf(departments: readonly SlpcDepartment[]): string | null {
  for (const department of departments) {
    const holder = department.roles.find((entry) => entry.role === "supervisor");
    if (holder !== undefined) return holder.agentId;
  }
  return null;
}

export function SlpcOrgChart(props: {
  departments: readonly SlpcDepartment[];
  supervisorId: string | null;
  agents: readonly SlpcBoardAgent[];
  busy?: boolean;
  onSetRole: (channelId: string, agentId: string, role: SlpcRole | null) => void;
  onSetSupervisor: (agentId: string) => void;
  onOpen?: ((channelId: string) => void) | undefined;
}) {
  const { t, format } = useText();
  const supervisor = () => props.agents.find((agent) => agent.id === props.supervisorId);
  const roleIn = (department: SlpcDepartment, agentId: string): SlpcRole | null =>
    department.roles.find((entry) => entry.agentId === agentId)?.role ?? null;
  const membersWith = (department: SlpcDepartment, role: SlpcRole | null) =>
    props.agents.filter((agent) => department.memberIds.includes(agent.id) && roleIn(department, agent.id) === role);
  const person = (department: SlpcDepartment, agent: SlpcBoardAgent) => (
    <div class="slpc-org-person">
      <AgentAvatar agent={agent} class="slpc-avatar" motion="hover" />
      <span class="slpc-org-name">{agent.name}</span>
      <Show when={department.openItems?.[agent.id]}>
        {(count) => (
          <Badge variant="secondary" title={t("slpcBoard.team.working", { count: count() })}>
            {format.number(count())}
          </Badge>
        )}
      </Show>
      <div class="slpc-org-role">
        <SlpcRoleSelect
          agentName={agent.name}
          value={roleIn(department, agent.id)}
          disabled={props.busy === true}
          onChange={(role) => props.onSetRole(department.id, agent.id, role)}
        />
      </div>
    </div>
  );
  const team = (department: SlpcDepartment) => (
    <ul class="slpc-org-team">
      <For each={[...membersWith(department, "peer"), ...membersWith(department, "qc")]}>
        {(agent) => <li>{person(department, agent)}</li>}
      </For>
      <For each={MISSING.filter(([role]) => role !== "lead" && membersWith(department, role).length === 0)}>
        {([, key]) => (
          <li>
            <span class="slpc-team-missing">
              <TriangleAlert aria-hidden="true" />
              {t(key)}
            </span>
          </li>
        )}
      </For>
    </ul>
  );
  return (
    <section class="slpc-org" aria-label={t("slpcBoard.org.label")}>
      <div class="slpc-org-tree">
        <div class="slpc-org-person slpc-org-top">
          <Show when={supervisor()}>
            {(agent) => <AgentAvatar agent={agent()} class="slpc-avatar" motion="hover" />}
          </Show>
          <span class="slpc-org-name">{t("slpcBoard.role.supervisor")}</span>
          <div class="slpc-org-role">
            <NativeSelect
              class="slpc-role-select"
              aria-label={t("slpcBoard.org.supervisor")}
              value={props.supervisorId ?? ""}
              disabled={props.busy === true}
              onChange={(event) => {
                const next = event.currentTarget.value;
                event.currentTarget.value = props.supervisorId ?? "";
                if (next !== "") props.onSetSupervisor(next);
              }}
            >
              <option value="" disabled>
                {t("slpcBoard.org.choose")}
              </option>
              <For each={props.agents}>{(agent) => <option value={agent.id}>{agent.name}</option>}</For>
            </NativeSelect>
          </div>
        </div>
        <ul class="slpc-org-departments">
          <For each={props.departments}>
            {(department) => (
              <li class="slpc-org-department">
                <Show when={props.onOpen} fallback={<h2 class="slpc-org-title">{department.name}</h2>}>
                  <h2 class="slpc-org-title">
                    <Button variant="ghost" size="sm" onClick={() => props.onOpen?.(department.id)}>
                      {department.name}
                    </Button>
                  </h2>
                </Show>
                <Show
                  when={membersWith(department, "lead")[0]}
                  fallback={
                    <span class="slpc-team-missing">
                      <TriangleAlert aria-hidden="true" />
                      {t("slpcBoard.team.noLead")}
                    </span>
                  }
                >
                  {(lead) => person(department, lead())}
                </Show>
                {team(department)}
                <Show when={membersWith(department, null).length > 0}>
                  <div class="slpc-org-open">
                    <span class="slpc-muted">{t("slpcBoard.role.none")}</span>
                    <For each={membersWith(department, null)}>{(agent) => person(department, agent)}</For>
                  </div>
                </Show>
              </li>
            )}
          </For>
        </ul>
      </div>
    </section>
  );
}
