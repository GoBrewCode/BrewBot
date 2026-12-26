import { INPUT_LIMITS } from "@brewbot/contracts/input-limits";
import type { SlpcRole } from "@brewbot/contracts/ipc";
import { Button, ConfirmDialog, Field, Input, NativeSelect, Trash2 } from "@brewbot/ui";
import { AgentAvatar } from "@brewbot/ui/features/agents/AgentAvatar";
import { useText } from "@brewbot/ui/text";
import { createSignal, For, Show } from "solid-js";
import type { SlpcDepartment } from "./SlpcOrgChart";
import { SlpcRoleSelect } from "./SlpcRoleSelect";
import { SlpcTeamGap } from "./SlpcTeamGap";
import { SlpcTeamStage } from "./SlpcTeamStage";
import type { SlpcBoardAgent } from "./slpc-board-model";

export interface SlpcDepartmentsProps {
  department: SlpcDepartment;
  agents: readonly SlpcBoardAgent[];
  busy: boolean;
  stageOpen: boolean;
  onStageOpenChange: (open: boolean) => void;
  onMember: (agentId: string, present: boolean) => void;
  onSetRole: (agentId: string, role: SlpcRole | null) => void;
  onComplete?: (() => void) | undefined;
  onCreateBot: (name: string) => Promise<void>;
}

export function SlpcDepartments(props: SlpcDepartmentsProps) {
  const { t, errorMessage } = useText();
  const [removing, setRemoving] = createSignal<SlpcBoardAgent | null>(null);
  const [botName, setBotName] = createSignal("");
  const [botBusy, setBotBusy] = createSignal(false);
  const [botError, setBotError] = createSignal<unknown>();
  async function createBot(): Promise<void> {
    const name = botName().trim();
    if (name === "" || botBusy()) return;
    setBotBusy(true);
    setBotError(undefined);
    try {
      await props.onCreateBot(name);
      setBotName("");
    } catch (caught) {
      setBotError(caught);
    } finally {
      setBotBusy(false);
    }
  }
  const memberIds = () => props.department.memberIds;
  const members = () => props.agents.filter((agent) => memberIds().includes(agent.id));
  const roleOf = (agentId: string) => props.department.roles.find((entry) => entry.agentId === agentId)?.role ?? null;
  const cast = () => members().map((agent) => ({ agent, role: roleOf(agent.id), working: false }));
  let memberList: HTMLUListElement | undefined;
  const focusRole = (agent: SlpcBoardAgent) =>
    memberList?.children[members().indexOf(agent)]?.querySelector("select")?.focus();
  const others = () => props.agents.filter((agent) => !memberIds().includes(agent.id));
  return (
    <div class="slpc-departments slpc-departments-form">
      <Show when={members().length > 0}>
        <SlpcTeamStage
          members={cast()}
          open={props.stageOpen}
          onOpenChange={props.onStageOpenChange}
          actionLabel={(name) => t("slpcBoard.role.for", { name })}
          onTag={focusRole}
        />
      </Show>
      <div class="slpc-departments-block">
        <h2 class="slpc-departments-title">{t("channel.members.title")}</h2>
        <SlpcTeamGap roles={props.department.roles} busy={props.busy} onComplete={props.onComplete} />
        <ul class="slpc-departments-members" ref={(element) => (memberList = element)}>
          <For each={members()}>
            {(agent) => (
              <li>
                <AgentAvatar agent={agent} class="slpc-avatar slpc-org-avatar" motion="hover" />
                <span class="slpc-org-name">{agent.name}</span>
                <div class="slpc-org-role">
                  <SlpcRoleSelect
                    agentName={agent.name}
                    value={roleOf(agent.id)}
                    disabled={props.busy}
                    onChange={(role) => props.onSetRole(agent.id, role)}
                  />
                </div>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t("channel.members.remove", { name: agent.name })}
                  disabled={props.busy}
                  onClick={() => setRemoving(agent)}
                >
                  <Trash2 />
                </Button>
              </li>
            )}
          </For>
        </ul>
        <NativeSelect
          aria-label={t("channel.members.add")}
          value=""
          disabled={props.busy || others().length === 0}
          onChange={(event) => {
            const agentId = event.currentTarget.value;
            event.currentTarget.value = "";
            if (agentId !== "") props.onMember(agentId, true);
          }}
        >
          <option value="">{t("channel.members.add")}</option>
          <For each={others()}>{(agent) => <option value={agent.id}>{agent.name}</option>}</For>
        </NativeSelect>
        <div class="slpc-departments-newbot">
          <Field label={t("slpcBoard.team.botName")}>
            <Input
              maxlength={INPUT_LIMITS.agentName}
              value={botName()}
              disabled={botBusy()}
              onValueChange={setBotName}
            />
          </Field>
          <Button
            size="sm"
            variant="outline"
            disabled={botBusy() || botName().trim() === ""}
            onClick={() => void createBot()}
          >
            {t("slpcBoard.team.newBot")}
          </Button>
        </div>
        <Show when={botError()}>
          <p class="slpc-sheet-error" role="alert">
            {errorMessage(botError(), t("slpcBoard.team.botError"))}
          </p>
        </Show>
      </div>
      <Show when={removing()} keyed>
        {(agent) => (
          <ConfirmDialog
            open
            tone="default"
            title={t("slpcBoard.members.removeTitle", { name: agent.name })}
            description={<p>{t("slpcBoard.members.removeWarning")}</p>}
            confirmLabel={t("slpcBoard.plan.remove")}
            cancelLabel={t("common.cancel")}
            onCancel={() => setRemoving(null)}
            onConfirm={() => {
              props.onMember(agent.id, false);
              setRemoving(null);
            }}
          />
        )}
      </Show>
    </div>
  );
}
