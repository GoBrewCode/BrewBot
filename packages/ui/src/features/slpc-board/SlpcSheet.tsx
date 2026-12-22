import {
  SLPC_PRIORITIES,
  SLPC_SEVERITIES,
  type SlpcChange,
  type SlpcItemDetail,
  type SlpcSeverity,
  type SlpcState,
} from "@brewbot/contracts/ipc";
import { Badge, Button, Field, IconButton, Input, NativeSelect, Textarea, X } from "@brewbot/ui";
import { useText } from "@brewbot/ui/text";
import { createStore, For, Show } from "solid-js";
import { SlpcInterventionForm } from "./SlpcInterventionForm";
import { SlpcTimeline } from "./SlpcTimeline";
import {
  buildAssignChange,
  buildUpdateChange,
  canSaveDetail,
  draftFromItem,
  PRIORITY_KEY,
  pickOption,
  type SlpcBoardAgent,
  type SlpcDetailDraft,
  type SlpcParentChoice,
  STATE_KEY,
  TYPE_KEY,
} from "./slpc-board-model";

const SEVERITY_KEY = {
  Low: "slpcBoard.severity.low",
  Medium: "slpcBoard.severity.medium",
  High: "slpcBoard.severity.high",
  Critical: "slpcBoard.severity.critical",
} as const satisfies Record<SlpcSeverity, string>;

export interface SlpcSheetProps {
  detail: SlpcItemDetail | null;
  agents: readonly SlpcBoardAgent[];
  /** Items that can be the parent of this item. */
  parents: readonly SlpcParentChoice[];
  busy: boolean;
  error?: unknown;
  onClose: () => void;
  onApply: (change: SlpcChange) => void;
}

/** Right-hand sheet for one item. It only shows the detail and reports changes; the page writes them. */
export function SlpcSheet(props: SlpcSheetProps) {
  const { t } = useText();
  return (
    <Show when={props.detail} keyed>
      {(detail) => (
        <aside
          class="slpc-sheet"
          onKeyDown={(event) => {
            if (event.key === "Escape") props.onClose();
          }}
        >
          <header class="slpc-sheet-header">
            <Badge variant="secondary">{t(TYPE_KEY[detail.item.type])}</Badge>
            <span class="slpc-sheet-id">#{detail.item.id}</span>
            <IconButton
              label={t("slpcBoard.sheet.close")}
              variant="ghost"
              size="icon-sm"
              onClick={() => props.onClose()}
            >
              <X aria-hidden="true" />
            </IconButton>
          </header>
          <SheetBody
            detail={detail}
            agents={props.agents}
            parents={props.parents}
            busy={props.busy}
            error={props.error}
            onApply={props.onApply}
          />
        </aside>
      )}
    </Show>
  );
}

function SheetBody(props: Omit<SlpcSheetProps, "detail" | "onClose"> & { detail: SlpcItemDetail }) {
  const { t, errorMessage } = useText();
  const item = () => props.detail.item;
  const [draft, setDraft] = createStore<SlpcDetailDraft>(draftFromItem(props.detail.item));
  const [holder, setHolder] = createStore({
    agentId: props.detail.item.assigneeAgentId ?? "",
    name: props.detail.item.assigneeLabel ?? "",
  });
  const change = () => buildUpdateChange(item(), draft);
  const parentChoices = () => props.parents.filter((parent) => parent.id !== item().id);

  const save = (event: SubmitEvent) => {
    event.preventDefault();
    const next = change();
    if (props.busy || next === null || !canSaveDetail(draft)) return;
    props.onApply(next);
  };

  return (
    <div class="slpc-sheet-body">
      <Show when={props.error}>
        <p class="slpc-sheet-error" role="alert">
          {errorMessage(props.error, t("slpcBoard.sheet.error"))}
        </p>
      </Show>
      <form class="slpc-form" onSubmit={save}>
        <Field label={t("slpcBoard.field.title")} required>
          <Input
            value={draft.title}
            maxlength={200}
            required
            onValueChange={(value) =>
              setDraft((d) => {
                d.title = value;
              })
            }
          />
        </Field>
        <Field label={t("slpcBoard.field.description")}>
          <Textarea
            value={draft.description}
            onValueChange={(value) =>
              setDraft((d) => {
                d.description = value;
              })
            }
          />
        </Field>
        <Field label={t("slpcBoard.field.acceptanceCriteria")}>
          <Textarea
            value={draft.acceptanceCriteria}
            onValueChange={(value) =>
              setDraft((d) => {
                d.acceptanceCriteria = value;
              })
            }
          />
        </Field>
        <Field label={t("slpcBoard.field.priority")}>
          <NativeSelect
            value={draft.priority}
            onChange={(event) =>
              setDraft((d) => {
                d.priority = pickOption(SLPC_PRIORITIES, event.currentTarget.value) ?? d.priority;
              })
            }
          >
            <For each={SLPC_PRIORITIES}>
              {(priority) => <option value={priority}>{t(PRIORITY_KEY[priority])}</option>}
            </For>
          </NativeSelect>
        </Field>
        <Show when={item().type === "Bug"}>
          <Field label={t("slpcBoard.field.severity")}>
            <NativeSelect
              value={draft.severity ?? ""}
              onChange={(event) =>
                setDraft((d) => {
                  d.severity = pickOption(SLPC_SEVERITIES, event.currentTarget.value);
                })
              }
            >
              <option value="">{t("slpcBoard.severity.none")}</option>
              <For each={SLPC_SEVERITIES}>
                {(severity) => <option value={severity}>{t(SEVERITY_KEY[severity])}</option>}
              </For>
            </NativeSelect>
          </Field>
        </Show>
        <Field label={t("slpcBoard.field.parent")}>
          <NativeSelect
            value={draft.parentId === null ? "" : String(draft.parentId)}
            onChange={(event) =>
              setDraft((d) => {
                d.parentId = event.currentTarget.value === "" ? null : Number(event.currentTarget.value);
              })
            }
          >
            <option value="">{t("slpcBoard.field.parent.none")}</option>
            <For each={parentChoices()}>
              {(parent) => <option value={String(parent.id)}>{`#${parent.id} ${parent.title}`}</option>}
            </For>
          </NativeSelect>
        </Field>
        <Field label={t("slpcBoard.field.worktreePath")}>
          <Input
            value={draft.worktreePath}
            onValueChange={(value) =>
              setDraft((d) => {
                d.worktreePath = value;
              })
            }
          />
        </Field>
        <Field label={t("slpcBoard.field.worktreeBranch")}>
          <Input
            value={draft.worktreeBranch}
            onValueChange={(value) =>
              setDraft((d) => {
                d.worktreeBranch = value;
              })
            }
          />
        </Field>
        <Field label={t("slpcBoard.field.specPath")}>
          <Input
            value={draft.specPath}
            onValueChange={(value) =>
              setDraft((d) => {
                d.specPath = value;
              })
            }
          />
        </Field>
        <div class="slpc-form-actions">
          <Button type="submit" disabled={props.busy || change() === null || !canSaveDetail(draft)}>
            {t("slpcBoard.sheet.save")}
          </Button>
        </div>
      </form>

      <section class="slpc-holder">
        <h3 class="slpc-section-title">{t("slpcBoard.field.holder")}</h3>
        <Field label={t("slpcBoard.filter.owner")}>
          <NativeSelect
            value={holder.agentId}
            onChange={(event) =>
              setHolder((d) => {
                d.agentId = event.currentTarget.value;
              })
            }
          >
            <option value="">{t("slpcBoard.owner.none")}</option>
            <For each={props.agents}>{(agent) => <option value={agent.id}>{agent.name}</option>}</For>
          </NativeSelect>
        </Field>
        <Field label={t("slpcBoard.field.holderName")}>
          <Input
            value={holder.name}
            onValueChange={(value) =>
              setHolder((d) => {
                d.name = value;
              })
            }
          />
        </Field>
        <Button
          variant="outline"
          size="sm"
          disabled={props.busy}
          onClick={() => props.onApply(buildAssignChange(item().id, holder.agentId || null, holder.name))}
        >
          {t("slpcBoard.field.holder.assign")}
        </Button>
      </section>

      <section class="slpc-holder">
        <h3 class="slpc-section-title">{t("slpcBoard.transition.title")}</h3>
        <Show
          when={props.detail.allowedNextStates.length > 0}
          fallback={<p class="slpc-muted">{t("slpcBoard.transition.none")}</p>}
        >
          <div class="slpc-transitions">
            <For each={props.detail.allowedNextStates}>
              {(state: SlpcState) => (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={props.busy}
                  onClick={() => props.onApply({ kind: "transition", itemId: item().id, state })}
                >
                  {t(STATE_KEY[state])}
                </Button>
              )}
            </For>
          </div>
        </Show>
      </section>

      <SlpcTimeline activity={props.detail.activity} interventions={props.detail.interventions} />
      <SlpcInterventionForm itemId={item().id} busy={props.busy} onApply={props.onApply} />
    </div>
  );
}
