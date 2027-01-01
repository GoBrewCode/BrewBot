import type { SlpcWorkItem } from "@brewbot/contracts/ipc";
import { createSignal, For, Show } from "solid-js";
import { Button } from "../../../button";
import { Field, Textarea } from "../../../form";
import { Spinner } from "../../../surface";
import { useText } from "../../../text";
import { type SlpcPlanDetail, SlpcPlanToApprove } from "../../slpc-board/SlpcPlanToApprove";
import type { SlpcBoardAgent, SlpcPlanDraft } from "../../slpc-board/slpc-board-model";

export interface PlanGoal {
  id: number;
  title: string;
  items: readonly SlpcWorkItem[];
  failure: string | null;
}

export interface PlanSectionProps {
  goals: readonly PlanGoal[];
  members: readonly SlpcBoardAgent[];
  details: (item: SlpcWorkItem) => SlpcPlanDetail | undefined;
  loading: boolean;
  loadError?: string | undefined;
  busy: boolean;
  rowErrors: Readonly<Record<number, string>>;
  notice?: string | null | undefined;
  onRetry: () => void;
  onEdit: (item: SlpcWorkItem, draft: SlpcPlanDraft) => Promise<boolean>;
  onRemove: (item: SlpcWorkItem) => Promise<void>;
  onApprove: (items: readonly SlpcWorkItem[]) => Promise<void>;
  onAskForChanges: (text: string) => Promise<boolean>;
  onReplan: (goalId: number, message: string) => Promise<boolean>;
  onNewGoal?: (() => void) | undefined;
}

export function PlanSection(props: PlanSectionProps) {
  const { t } = useText();
  const [message, setMessage] = createSignal("");
  const empty = () => !props.loading && props.loadError === undefined && props.goals.length === 0;

  async function replan(goalId: number): Promise<void> {
    if (props.busy) return;
    if (await props.onReplan(goalId, message().trim())) setMessage("");
  }

  return (
    <section class="fh-plan" aria-label={t("factoryPlan.title")} aria-busy={props.busy ? "true" : undefined}>
      <Show when={props.loadError}>
        {(message) => (
          <div class="fh-panel" role="alert">
            <p class="fh-error">{t("factoryPlan.error")}</p>
            <p class="fh-muted">{message()}</p>
            <Button variant="outline" size="sm" onClick={() => props.onRetry()}>
              {t("slpcBoard.retry")}
            </Button>
          </div>
        )}
      </Show>

      <Show when={props.notice}>
        {(notice) => (
          <p class="fh-muted" role="status">
            {notice()}
          </p>
        )}
      </Show>

      <Show when={props.loading}>
        <div class="fh-loading" role="status">
          <Spinner size="lg" />
          <span class="fh-sr-only">{t("factoryPlan.loading")}</span>
        </div>
      </Show>

      <Show when={empty()}>
        <p class="fh-muted">{t("factoryPlan.empty")}</p>
        <Show when={props.onNewGoal}>
          <div>
            <Button variant="outline" size="sm" onClick={() => props.onNewGoal?.()}>
              {t("factoryPlan.newGoal")}
            </Button>
          </div>
        </Show>
      </Show>

      <For each={props.goals}>
        {(goal) => (
          <div class="fh-plan-goal">
            <Show when={goal.failure}>
              {(reason) => (
                <div class="fh-panel" role="alert">
                  <p class="fh-panel-title">{t("factoryPlan.failed.title", { goal: goal.title })}</p>
                  <p class="fh-muted">{t("factoryPlan.failed.reason", { reason: reason() })}</p>
                  <Field label={t("factoryPlan.replan.message")}>
                    <Textarea
                      value={message()}
                      placeholder={t("factoryPlan.replan.messagePlaceholder")}
                      onValueChange={(value) => setMessage(value)}
                    />
                  </Field>
                  <Button variant="outline" size="sm" disabled={props.busy} onClick={() => void replan(goal.id)}>
                    {t("factoryPlan.replan.button")}
                  </Button>
                </div>
              )}
            </Show>
            <Show when={goal.items.length > 0}>
              <SlpcPlanToApprove
                title={goal.title}
                items={goal.items}
                members={props.members}
                busy={props.busy}
                rowErrors={props.rowErrors}
                details={props.details}
                onEdit={props.onEdit}
                onRemove={props.onRemove}
                onApprove={props.onApprove}
                onAskForChanges={props.onAskForChanges}
              />
            </Show>
          </div>
        )}
      </For>
    </section>
  );
}
