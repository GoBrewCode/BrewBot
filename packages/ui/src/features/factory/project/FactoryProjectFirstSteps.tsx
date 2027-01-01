import { Button, Check } from "@brewbot/ui";
import { useText } from "@brewbot/ui/text";
import { Show } from "solid-js";
import type { ProjectSection } from "./FactoryProjectView";

export interface FactoryProjectFirstStepsProps {
  criteria: { met: number; total: number } | null;
  rulesSet: boolean | null;
  onRerunCheck: () => void;
  onOpenSection: (section: ProjectSection) => void;
  onNewGoal?: () => void;
}

export function FactoryProjectFirstSteps(props: FactoryProjectFirstStepsProps) {
  const { t, format } = useText();
  const checksDone = () =>
    props.criteria !== null && props.criteria.total > 0 && props.criteria.met === props.criteria.total;
  const checksLabel = () =>
    props.criteria === null ? "--" : `${format.number(props.criteria.met)}/${format.number(props.criteria.total)}`;
  return (
    <section class="fp-first" aria-labelledby="fp-first-title">
      <h3 id="fp-first-title" class="fp-section-title">
        {t("factoryProject.firstSteps.title")}
      </h3>
      <ol class="fp-steps">
        <li class="fp-step" data-done={checksDone() ? "" : undefined}>
          <span class="fp-step-mark" aria-hidden="true">
            <Show when={checksDone()} fallback="1">
              <Check />
            </Show>
          </span>
          <div class="fp-step-body">
            <h4 class="fp-step-title">
              {t("factoryProject.firstSteps.checks.title")}
              <Show when={checksDone()}>
                <span class="fp-sr-only">{t("factoryProject.done")}</span>
              </Show>
            </h4>
            <p class="fp-muted">{t("factoryProject.firstSteps.checks.text", { score: checksLabel() })}</p>
            <Button variant="outline" size="xs" onClick={() => props.onRerunCheck()}>
              {t("factoryProject.header.runCheck")}
            </Button>
          </div>
        </li>
        <li class="fp-step" data-done={props.rulesSet === true ? "" : undefined}>
          <span class="fp-step-mark" aria-hidden="true">
            <Show when={props.rulesSet === true} fallback="2">
              <Check />
            </Show>
          </span>
          <div class="fp-step-body">
            <h4 class="fp-step-title">
              {t("factoryProject.firstSteps.rules.title")}
              <Show when={props.rulesSet === true}>
                <span class="fp-sr-only">{t("factoryProject.done")}</span>
              </Show>
            </h4>
            <p class="fp-muted">{t("factoryProject.firstSteps.rules.text")}</p>
            <Button variant="outline" size="xs" onClick={() => props.onOpenSection("rules")}>
              {t("factoryProject.firstSteps.rules.action")}
            </Button>
          </div>
        </li>
        <li class="fp-step">
          <span class="fp-step-mark" aria-hidden="true">
            3
          </span>
          <div class="fp-step-body">
            <h4 class="fp-step-title">{t("factoryProject.firstSteps.goal.title")}</h4>
            <p class="fp-muted">{t("factoryProject.firstSteps.goal.text")}</p>
            <Show when={props.onNewGoal}>
              <Button size="xs" onClick={() => props.onNewGoal?.()}>
                {t("factoryProject.header.newGoal")}
              </Button>
            </Show>
          </div>
        </li>
      </ol>
    </section>
  );
}
