import type { SlpcChannelRole } from "@brewbot/contracts/ipc";
import { missingSlpcRoles } from "@brewbot/contracts/ipc";
import { Button, TriangleAlert } from "@brewbot/ui";
import { useText } from "@brewbot/ui/text";
import { Show } from "solid-js";
import { ROLE_KEY } from "./slpc-board-model";

export function SlpcTeamGap(props: {
  roles: readonly SlpcChannelRole[];
  busy?: boolean | undefined;
  onComplete?: (() => void) | undefined;
}) {
  const { t } = useText();
  const missing = () =>
    missingSlpcRoles(props.roles)
      .map((role) => t(ROLE_KEY[role]))
      .join(", ");
  return (
    <Show when={missing() !== ""}>
      <div class="slpc-team-gap" role="status">
        <span class="slpc-team-missing">
          <TriangleAlert aria-hidden="true" />
          {t("slpcBoard.team.needs", { roles: missing() })}
        </span>
        <Show when={props.onComplete}>
          <Button size="sm" disabled={props.busy === true} onClick={() => props.onComplete?.()}>
            {t("slpcBoard.team.complete")}
          </Button>
        </Show>
      </div>
    </Show>
  );
}
