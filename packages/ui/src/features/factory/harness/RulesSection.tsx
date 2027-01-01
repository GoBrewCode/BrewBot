import { createSignal, Show } from "solid-js";
import { Button } from "../../../button";
import { Field, Input, Textarea } from "../../../form";
import { useText } from "../../../text";

export interface RulesValue {
  rules: string;
  testCommand: string | null;
  doneWhen: string | null;
}

export interface RulesSectionProps {
  projectName: string;
  value: RulesValue;
  busy: boolean;
  error?: string | undefined;
  saved?: boolean | undefined;
  onSave: (value: RulesValue) => void;
}

export function RulesSection(props: RulesSectionProps) {
  const { t } = useText();
  const [rules, setRules] = createSignal(props.value.rules);
  const [testCommand, setTestCommand] = createSignal(props.value.testCommand ?? "");
  const [doneWhen, setDoneWhen] = createSignal(props.value.doneWhen ?? "");
  const changed = () =>
    rules() !== props.value.rules ||
    testCommand().trim() !== (props.value.testCommand ?? "") ||
    doneWhen().trim() !== (props.value.doneWhen ?? "");

  function save(): void {
    if (props.busy || !changed()) return;
    props.onSave({
      rules: rules(),
      testCommand: testCommand().trim() === "" ? null : testCommand().trim(),
      doneWhen: doneWhen().trim() === "" ? null : doneWhen().trim(),
    });
  }

  return (
    <section class="fh-rules" aria-label={t("factoryPlan.rules.title")} aria-busy={props.busy ? "true" : undefined}>
      <Show when={props.error}>
        {(message) => (
          <p class="fh-error" role="alert">
            {message()}
          </p>
        )}
      </Show>
      <Show when={props.saved}>
        <p class="fh-muted" role="status">
          {t("factoryPlan.rules.saved")}
        </p>
      </Show>

      <form
        class="fh-rules-form"
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        <Field label={t("factoryPlan.rules.rules")} description={t("factoryPlan.rules.rulesHint")}>
          <Textarea value={rules()} disabled={props.busy} onValueChange={(value) => setRules(value)} />
        </Field>
        <Field label={t("factoryPlan.rules.testCommand")} description={t("factoryPlan.rules.testCommandHint")}>
          <Input
            value={testCommand()}
            placeholder={t("factoryPlan.rules.testCommandPlaceholder")}
            disabled={props.busy}
            onValueChange={(value) => setTestCommand(value)}
          />
        </Field>
        <Field label={t("factoryPlan.rules.doneWhen")} description={t("factoryPlan.rules.doneWhenHint")}>
          <Textarea
            value={doneWhen()}
            placeholder={t("factoryPlan.rules.doneWhenPlaceholder")}
            disabled={props.busy}
            onValueChange={(value) => setDoneWhen(value)}
          />
        </Field>
        <div class="fh-rules-actions">
          <Button type="submit" size="sm" disabled={props.busy || !changed()}>
            {t("factoryPlan.rules.save")}
          </Button>
        </div>
      </form>
    </section>
  );
}
