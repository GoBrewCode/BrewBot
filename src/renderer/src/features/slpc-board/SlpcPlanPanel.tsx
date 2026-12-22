import { Button } from "@brewbot/ui";
import { SlpcPlanToApprove } from "@brewbot/ui/features/slpc-board/SlpcPlanToApprove";
import type { SlpcBoardAgent } from "@brewbot/ui/features/slpc-board/slpc-board-model";
import { useText } from "@brewbot/ui/text";
import { Match, onCleanup, Switch } from "solid-js";
import type { SlpcBoardHost } from "./slpc-board-port";
import { createSlpcPlan } from "./slpc-plan-controller";

export function SlpcPlanPanel(props: {
  host: SlpcBoardHost;
  channelId: string;
  title: string;
  members: readonly SlpcBoardAgent[];
}) {
  const { t, errorMessage } = useText();
  const plan = createSlpcPlan(props.host, props.channelId);
  onCleanup(plan.dispose);
  return (
    <Switch>
      <Match when={plan.loadError() !== undefined && plan.items().length === 0}>
        <div class="slpc-state" role="alert">
          <p>{errorMessage(plan.loadError(), t("slpcBoard.plan.loadError"))}</p>
          <Button variant="outline" size="sm" onClick={() => void plan.reload()}>
            {t("slpcBoard.retry")}
          </Button>
        </div>
      </Match>
      <Match when={plan.loading()}>
        <p class="slpc-state" role="status">
          {t("slpcBoard.plan.loading")}
        </p>
      </Match>
      <Match when={true}>
        <SlpcPlanToApprove
          title={props.title}
          items={plan.items()}
          members={props.members}
          busy={plan.busy()}
          rowErrors={plan.rowErrors()}
          notice={plan.notice()}
          onEdit={plan.edit}
          onRemove={plan.remove}
          onApprove={plan.approve}
          onAskForChanges={plan.askForChanges}
        />
      </Match>
    </Switch>
  );
}
