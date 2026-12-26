import type { SlpcChannelRole } from "@brewbot/contracts/ipc";
import { SLPC_ROLES } from "@brewbot/contracts/ipc";
import { AgentAvatar } from "@brewbot/ui/features/agents/AgentAvatar";
import { useText } from "@brewbot/ui/text";
import { For, Show } from "solid-js";
import { SlpcTeamGap } from "./SlpcTeamGap";
import { ROLE_KEY, type SlpcBoardAgent } from "./slpc-board-model";

export function SlpcChannelTeam(props: {
  roles: readonly SlpcChannelRole[];
  agents: readonly SlpcBoardAgent[];
  busy?: boolean | undefined;
  onComplete?: (() => void) | undefined;
}) {
  const { t } = useText();
  const people = () =>
    SLPC_ROLES.flatMap((role) =>
      props.roles.flatMap((entry) => {
        const agent = entry.role === role ? props.agents.find(({ id }) => id === entry.agentId) : undefined;
        return agent ? [{ agent, role }] : [];
      }),
    );
  return (
    <section class="slpc-team" aria-label={t("slpcBoard.team.label")}>
      <Show when={people().length > 0}>
        <ul class="slpc-team-members">
          <For each={people()} keyed={(person) => person.agent.id}>
            {(person) => (
              <li class="slpc-team-part">
                <AgentAvatar agent={person().agent} class="slpc-project-face" motion="hover" />
                <span class="slpc-team-name">
                  <span>{person().agent.name}</span>
                  <span class="slpc-team-role">{t(ROLE_KEY[person().role])}</span>
                </span>
              </li>
            )}
          </For>
        </ul>
      </Show>
      <SlpcTeamGap roles={props.roles} busy={props.busy} onComplete={props.onComplete} />
    </section>
  );
}
