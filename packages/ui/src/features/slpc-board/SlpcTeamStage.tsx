import type { SlpcRole } from "@brewbot/contracts/ipc";
import { Button } from "@brewbot/ui";
import { AgentAvatar } from "@brewbot/ui/features/agents/AgentAvatar";
import { AgentToon } from "@brewbot/ui/features/agents/AgentToon";
import { ToonCast, ToonPodium, ToonSays, ToonSpot, ToonStage } from "@brewbot/ui/features/agents/ToonStage";
import { useText } from "@brewbot/ui/text";
import { For, Show } from "solid-js";
import { ROLE_KEY, type SlpcBoardAgent } from "./slpc-board-model";

export const SLPC_STAGE_LIMIT = 8;

const PODIUM_LEVEL = { supervisor: 6, chief: 5, lead: 4, qc: 3, peer: 2 } as const satisfies Record<
  SlpcRole,
  1 | 2 | 3 | 4 | 5 | 6
>;

export interface SlpcStageMember {
  agent: SlpcBoardAgent;
  role: SlpcRole | null;
  task?: { id: number; title: string } | undefined;
  working: boolean;
}

function rank(member: SlpcStageMember): number {
  if (member.role === "supervisor") return 0;
  if (member.role === "chief") return 1;
  if (member.role === "lead") return 2;
  if (member.role === null) return 5;
  return member.task === undefined ? 4 : 3;
}

export function stageMembers(members: readonly SlpcStageMember[]): SlpcStageMember[] {
  return [...members].sort((a, b) => rank(a) - rank(b)).slice(0, SLPC_STAGE_LIMIT);
}

export function SlpcTeamStage(props: {
  members: readonly SlpcStageMember[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  actionLabel?: (name: string) => string;
  onTag: (agent: SlpcBoardAgent) => void;
}) {
  const { t, format } = useText();
  const shown = () => stageMembers(props.members);
  const more = () => props.members.length - shown().length;
  const actionLabel = (name: string) => props.actionLabel?.(name) ?? t("slpcBoard.stage.tag", { name });
  const podiumLevel = (role: SlpcRole | null) => (role === null ? 1 : PODIUM_LEVEL[role]);
  const roleText = (role: SlpcRole | null) => t(role === null ? "slpcBoard.role.none" : ROLE_KEY[role]);
  const moreText = () => t("slpcBoard.stage.more", { count: format.number(more()) });
  return (
    <ToonStage
      label={t("slpcBoard.stage.team")}
      open={props.open}
      onOpenChange={props.onOpenChange}
      collapsed={
        <>
          <For each={shown()}>
            {(member) => <AgentAvatar agent={member.agent} seed={member.agent.id} class="toon-mini" />}
          </For>
          <Show when={more() > 0}>
            <span class="toon-more">{moreText()}</span>
          </Show>
        </>
      }
    >
      <ToonCast>
        <For each={shown()} keyed={(member) => member.agent.id}>
          {(member) => (
            <ToonSpot>
              <Show when={member().task}>{(task) => <ToonSays>{task().title}</ToonSays>}</Show>
              <Button
                variant="ghost"
                class="toon-actor"
                aria-label={actionLabel(member().agent.name)}
                onClick={() => props.onTag(member().agent)}
              >
                <AgentToon agent={member().agent} seed={member().agent.id} size="md" working={member().working} />
                <ToonPodium level={podiumLevel(member().role)}>{roleText(member().role)}</ToonPodium>
                <span class="toon-name">{member().agent.name}</span>
              </Button>
            </ToonSpot>
          )}
        </For>
        <Show when={more() > 0}>
          <li class="toon-more">{moreText()}</li>
        </Show>
      </ToonCast>
    </ToonStage>
  );
}
