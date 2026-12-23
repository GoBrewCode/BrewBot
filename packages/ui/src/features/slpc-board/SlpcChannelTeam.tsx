import type { SlpcChannelRole, SlpcRole } from "@brewbot/contracts/ipc";
import { Button, TriangleAlert } from "@brewbot/ui";
import { useText } from "@brewbot/ui/text";
import { For, Show } from "solid-js";
import { ROLE_KEY, type SlpcBoardAgent } from "./slpc-board-model";

const MISSING_KEY = {
  supervisor: "slpcBoard.team.noSupervisor",
  lead: "slpcBoard.team.noLead",
  peer: "slpcBoard.team.noPeer",
  qc: "slpcBoard.team.noQc",
} as const satisfies Record<SlpcRole, string>;

const PARTS = [
  { role: "supervisor", label: ROLE_KEY.supervisor },
  { role: "lead", label: ROLE_KEY.lead },
  { role: "peer", label: "slpcBoard.team.peers" },
  { role: "qc", label: ROLE_KEY.qc },
] as const;

export function SlpcChannelTeam(props: {
  roles: readonly SlpcChannelRole[];
  agents: readonly SlpcBoardAgent[];
  onOpen?: () => void;
}) {
  const { t } = useText();
  const namesOf = (role: SlpcRole): string[] =>
    props.roles.flatMap((entry) => {
      if (entry.role !== role) return [];
      const name = props.agents.find((agent) => agent.id === entry.agentId)?.name;
      return name === undefined ? [] : [name];
    });
  return (
    <section class="slpc-team" aria-label={t("slpcBoard.team.label")}>
      <For each={PARTS}>
        {(part) => (
          <Show
            when={namesOf(part.role).length > 0}
            fallback={
              <span class="slpc-team-missing">
                <TriangleAlert aria-hidden="true" />
                {t(MISSING_KEY[part.role])}
              </span>
            }
          >
            <span class="slpc-team-part">
              <span class="slpc-team-role">{t(part.label)}</span>
              <span>{namesOf(part.role).join(", ")}</span>
            </span>
          </Show>
        )}
      </For>
      <Show when={props.onOpen}>
        <Button class="slpc-team-open" variant="outline" size="sm" onClick={() => props.onOpen?.()}>
          {t("slpcBoard.sheet.openGroup")}
        </Button>
      </Show>
    </section>
  );
}
