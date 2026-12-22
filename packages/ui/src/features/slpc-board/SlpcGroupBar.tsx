import { Button } from "@brewbot/ui";
import { useText } from "@brewbot/ui/text";
import { Show } from "solid-js";

export function SlpcGroupBar(props: {
  pendingApproval: number;
  status?: string | null;
  onNewGoal: () => void;
  onOpenPlan: () => void;
}) {
  const { t, format } = useText();
  return (
    <div class="slpc-group-bar" role="toolbar" aria-label={t("slpcBoard.group.bar")}>
      <Button variant="outline" size="sm" onClick={() => props.onNewGoal()}>
        {t("slpcBoard.goal.new")}
      </Button>
      <Button variant="ghost" size="sm" onClick={() => props.onOpenPlan()}>
        {t("slpcBoard.plan.open", { count: format.number(props.pendingApproval) })}
      </Button>
      <Show when={props.status}>
        {(status) => (
          <p class="slpc-muted" role="status">
            {status()}
          </p>
        )}
      </Show>
    </div>
  );
}
