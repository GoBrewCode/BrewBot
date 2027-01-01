import {
  SLPC_LIMITS,
  type SlpcChange,
  type SlpcReview,
  type SlpcStage,
  type SlpcVerdict,
  type SlpcWorkItem,
} from "@brewbot/contracts/ipc";
import { Badge, Button, Field, Textarea } from "@brewbot/ui";
import { useText } from "@brewbot/ui/text";
import { createEffect, createSignal, For, Show } from "solid-js";

const STEPS = ["approve", "work", "qc", "lead", "done"] as const;
type Step = (typeof STEPS)[number];

const STEP_KEY = {
  approve: "slpcBoard.review.stage.approve",
  work: "slpcBoard.review.stage.work",
  qc: "slpcBoard.review.stage.qc",
  lead: "slpcBoard.review.stage.lead",
  done: "slpcBoard.review.stage.closed",
} as const satisfies Record<Step, string>;

const VERDICT_KEY = {
  pass: "slpcBoard.review.verdict.pass",
  fail: "slpcBoard.review.verdict.fail",
} as const satisfies Record<SlpcVerdict, string>;

const PASSED_BY_PERSON = "Checked by a person";

function stepOf(stage: SlpcStage): Step {
  return stage === "blocked" ? "work" : stage;
}

type StepState = "done" | "current" | "later";

function createSendBackDraft(item: () => SlpcWorkItem | null) {
  const [backOpen, setBackOpen] = createSignal(false);
  const [reason, setReason] = createSignal("");
  let seen = "";
  createEffect(
    () => {
      const next = item();
      return next === null ? "" : `${next.id}:${next.updatedAt}`;
    },
    (key) => {
      if (key === seen) return;
      seen = key;
      setReason("");
      setBackOpen(false);
    },
  );
  return { backOpen, setBackOpen, reason, setReason };
}

export function SlpcReviewPanel(props: {
  item: SlpcWorkItem;
  review: SlpcReview;
  busy: boolean;
  onApply: (change: SlpcChange) => void;
}) {
  const { t } = useText();
  const draft = createSendBackDraft(() => props.item);
  const backOpen = draft.backOpen;
  const setBackOpen = draft.setBackOpen;
  const reason = draft.reason;
  const setReason = draft.setReason;
  const current = () => stepOf(props.review.stage);
  const canRecord = () => props.item.channelId !== null && !props.item.goal && props.item.state === "Resolved";
  const reasonText = () => reason().trim();
  const pass = () =>
    props.onApply({ kind: "verdict", itemId: props.item.id, result: "pass", evidence: PASSED_BY_PERSON });
  const stepState = (step: Step): StepState => {
    const index = STEPS.indexOf(step);
    const at = STEPS.indexOf(current());
    return index < at ? "done" : index === at ? "current" : "later";
  };
  const sendBack = (event: SubmitEvent) => {
    event.preventDefault();
    const evidence = reasonText();
    if (props.busy || evidence === "" || evidence.length > SLPC_LIMITS.text) return;
    props.onApply({ kind: "verdict", itemId: props.item.id, result: "fail", evidence });
  };

  return (
    <div class="slpc-review">
      <nav class="slpc-review-progress" aria-label={t("slpcBoard.review.progress")}>
        <ol class="slpc-review-steps">
          <For each={STEPS}>
            {(step) => (
              <li
                class="slpc-review-step"
                data-step-state={stepState(step)}
                aria-current={step === current() ? "step" : undefined}
              >
                <span class="slpc-review-step-label">{t(STEP_KEY[step])}</span>
              </li>
            )}
          </For>
        </ol>
        <Show when={props.review.stage === "blocked"}>
          <Badge variant="warning-light">{t("slpcBoard.review.blocked")}</Badge>
        </Show>
        <Show when={props.review.round > 1}>
          <p class="slpc-review-round">
            {t("slpcBoard.review.round", { round: props.review.round, maxRounds: props.review.maxRounds })}
          </p>
        </Show>
        <Show when={(props.review.formalReturns ?? 0) > 0}>
          <Badge variant="secondary">
            {t("slpcBoard.review.formalReturns", { count: props.review.formalReturns ?? 0 })}
          </Badge>
        </Show>
      </nav>
      <Show when={props.review.requirements.length > 0}>
        <section class="slpc-holder">
          <h3 class="slpc-section-title">{t("slpcBoard.review.requirements")}</h3>
          <ul class="slpc-review-requirements">
            <For each={props.review.requirements}>
              {(requirement) => (
                <li class="slpc-review-requirement">
                  <span class="slpc-item-id">{requirement.id}</span>
                  <span class="slpc-review-text">{requirement.text}</span>
                  <Badge variant={requirement.covered ? "success-light" : "secondary"}>
                    {t(requirement.covered ? "slpcBoard.review.proved" : "slpcBoard.review.noEvidence")}
                  </Badge>
                </li>
              )}
            </For>
          </ul>
        </section>
      </Show>
      <Show when={props.review.verdict !== null || canRecord()}>
        <section class="slpc-holder">
          <h3 class="slpc-section-title">{t("slpcBoard.review.verdict.title")}</h3>
          <Show when={props.review.verdict}>
            {(verdict) => (
              <p>
                <Badge variant={verdict() === "pass" ? "success-light" : "destructive-light"}>
                  {t(VERDICT_KEY[verdict()])}
                </Badge>
              </p>
            )}
          </Show>
          <Show when={canRecord() && !backOpen()}>
            <div class="slpc-transitions">
              <Button size="sm" disabled={props.busy} onClick={() => pass()}>
                {t("slpcBoard.review.pass")}
              </Button>
              <Button variant="outline" size="sm" disabled={props.busy} onClick={() => setBackOpen(true)}>
                {t("slpcBoard.review.sendBack")}
              </Button>
            </div>
          </Show>
          <Show when={canRecord() && backOpen()}>
            <form class="slpc-form" onSubmit={sendBack}>
              <Field label={t("slpcBoard.review.reason")} required>
                <Textarea value={reason()} onValueChange={(value) => setReason(value)} required />
              </Field>
              <div class="slpc-form-actions">
                <Button variant="ghost" size="sm" onClick={() => setBackOpen(false)}>
                  {t("common.cancel")}
                </Button>
                <Button type="submit" size="sm" disabled={props.busy || reasonText() === ""}>
                  {t("slpcBoard.review.sendBack")}
                </Button>
              </div>
            </form>
          </Show>
        </section>
      </Show>
    </div>
  );
}
