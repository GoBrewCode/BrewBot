import {
  SLPC_INTERVENTION_SOURCES,
  SLPC_INTERVENTION_TYPES,
  type SlpcChange,
  type SlpcInterventionSource,
  type SlpcInterventionType,
} from "@brewbot/contracts/ipc";
import { Button, Field, Input, NativeSelect, Textarea } from "@brewbot/ui";
import { useText } from "@brewbot/ui/text";
import { createStore, For } from "solid-js";
import {
  buildInterventionChange,
  canSubmitIntervention,
  pickOption,
  type SlpcInterventionDraft,
} from "./slpc-board-model";

const TYPE_KEY = {
  correction: "slpcBoard.intervention.type.correction",
  override: "slpcBoard.intervention.type.override",
  escalation: "slpcBoard.intervention.type.escalation",
  approval: "slpcBoard.intervention.type.approval",
} as const satisfies Record<SlpcInterventionType, string>;

const SOURCE_KEY = {
  human: "slpcBoard.intervention.source.human",
  reviewer: "slpcBoard.intervention.source.reviewer",
  ci: "slpcBoard.intervention.source.ci",
  agent: "slpcBoard.intervention.source.agent",
} as const satisfies Record<SlpcInterventionSource, string>;

/** Adds an intervention to one item. The sheet passes the item id; the form never writes on its own. */
export function SlpcInterventionForm(props: { itemId: number; busy: boolean; onApply: (change: SlpcChange) => void }) {
  const { t } = useText();
  const [draft, setDraft] = createStore<SlpcInterventionDraft>({
    type: "correction",
    source: "human",
    description: "",
    impact: "",
  });
  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    if (props.busy || !canSubmitIntervention(draft)) return;
    props.onApply(buildInterventionChange(props.itemId, draft));
    setDraft((d) => {
      d.description = "";
    });
    setDraft((d) => {
      d.impact = "";
    });
  };
  return (
    <form class="slpc-form" onSubmit={submit}>
      <h3 class="slpc-section-title">{t("slpcBoard.intervention.title")}</h3>
      <Field label={t("slpcBoard.intervention.type")}>
        <NativeSelect
          value={draft.type}
          onChange={(event) =>
            setDraft((d) => {
              d.type = pickOption(SLPC_INTERVENTION_TYPES, event.currentTarget.value) ?? d.type;
            })
          }
        >
          <For each={SLPC_INTERVENTION_TYPES}>{(type) => <option value={type}>{t(TYPE_KEY[type])}</option>}</For>
        </NativeSelect>
      </Field>
      <Field label={t("slpcBoard.intervention.source")}>
        <NativeSelect
          value={draft.source}
          onChange={(event) =>
            setDraft((d) => {
              d.source = pickOption(SLPC_INTERVENTION_SOURCES, event.currentTarget.value) ?? d.source;
            })
          }
        >
          <For each={SLPC_INTERVENTION_SOURCES}>
            {(source) => <option value={source}>{t(SOURCE_KEY[source])}</option>}
          </For>
        </NativeSelect>
      </Field>
      <Field label={t("slpcBoard.field.description")} required>
        <Textarea
          value={draft.description}
          onValueChange={(value) =>
            setDraft((d) => {
              d.description = value;
            })
          }
          required
        />
      </Field>
      <Field label={t("slpcBoard.intervention.impact")}>
        <Input
          value={draft.impact}
          onValueChange={(value) =>
            setDraft((d) => {
              d.impact = value;
            })
          }
        />
      </Field>
      <div class="slpc-form-actions">
        <Button type="submit" disabled={props.busy || !canSubmitIntervention(draft)}>
          {t("slpcBoard.intervention.submit")}
        </Button>
      </div>
    </form>
  );
}
