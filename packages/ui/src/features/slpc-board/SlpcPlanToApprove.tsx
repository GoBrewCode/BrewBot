import { SLPC_LIMITS, type SlpcWorkItem } from "@brewbot/contracts/ipc";
import { Badge, Button, Field, Input, NativeSelect, Textarea } from "@brewbot/ui";
import { useText } from "@brewbot/ui/text";
import { createSignal, createStore, createUniqueId, For, Show } from "solid-js";
import {
  canSavePlanDraft,
  draftFromPlanItem,
  type SlpcBoardAgent,
  type SlpcPlanDraft,
  TYPE_KEY,
} from "./slpc-board-model";

export interface SlpcPlanDetail {
  difficulty: keyof typeof DIFFICULTY_KEY | null;
  files: readonly string[];
  waitsFor: readonly string[];
}

const DIFFICULTY_KEY = {
  light: "factoryPlan.detail.light",
  medium: "factoryPlan.detail.medium",
  heavy: "factoryPlan.detail.heavy",
} as const;

export interface SlpcPlanToApproveProps {
  title: string;
  details?: (item: SlpcWorkItem) => SlpcPlanDetail | undefined;
  items: readonly SlpcWorkItem[];
  members: readonly SlpcBoardAgent[];
  busy: boolean;
  rowErrors: Readonly<Record<number, string>>;
  notice?: string | null;
  onEdit: (item: SlpcWorkItem, draft: SlpcPlanDraft) => Promise<boolean>;
  onRemove: (item: SlpcWorkItem) => Promise<void>;
  onApprove: (items: readonly SlpcWorkItem[]) => Promise<void>;
  onAskForChanges: (text: string) => Promise<boolean>;
}

export function SlpcPlanToApprove(props: SlpcPlanToApproveProps) {
  const titleId = createUniqueId();
  const assigneeName = (item: SlpcWorkItem) =>
    props.members.find((member) => member.id === item.assigneeAgentId)?.name ??
    item.assigneeLabel ??
    t("slpcBoard.owner.none");
  const { t, format } = useText();
  const [editingId, setEditingId] = createSignal<number | null>(null);
  const [draft, setDraft] = createStore<SlpcPlanDraft>({
    title: "",
    acceptanceCriteria: "",
    assigneeAgentId: null,
    assigneeLabel: "",
  });
  const [request, setRequest] = createSignal("");
  const count = () => format.number(props.items.length);

  function startEdit(item: SlpcWorkItem): void {
    setDraft((state) => {
      Object.assign(state, draftFromPlanItem(item));
    });
    setEditingId(item.id);
  }

  async function saveEdit(event: SubmitEvent, item: SlpcWorkItem): Promise<void> {
    event.preventDefault();
    if (props.busy || !canSavePlanDraft(draft)) return;
    const saved = await props.onEdit(item, { ...draft, title: draft.title.trim() });
    if (saved) setEditingId(null);
  }

  async function sendRequest(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    const text = request().trim();
    if (props.busy || text === "") return;
    if (await props.onAskForChanges(text)) setRequest("");
  }

  return (
    <section class="slpc-plan" aria-labelledby={titleId}>
      <header class="slpc-plan-header">
        <div class="slpc-plan-heading">
          <h2 id={titleId} class="slpc-plan-title">
            {t("slpcBoard.plan.title")}
          </h2>
          <span class="slpc-plan-goal">{props.title}</span>
        </div>
        <Button
          size="sm"
          disabled={props.busy || props.items.length === 0}
          onClick={() => void props.onApprove(props.items)}
        >
          {t("slpcBoard.plan.approveAll", { count: count() })}
        </Button>
      </header>
      <Show when={props.notice}>
        <p class="slpc-muted" role="status">
          {props.notice}
        </p>
      </Show>
      <Show when={props.items.length > 0} fallback={<p class="slpc-muted">{t("slpcBoard.plan.empty")}</p>}>
        <ul class="slpc-plan-list" aria-label={t("slpcBoard.plan.list")}>
          <For each={props.items}>
            {(item) => (
              <li class="slpc-plan-row">
                <Show
                  when={editingId() === item.id}
                  fallback={
                    <div class="slpc-plan-view">
                      <div class="slpc-plan-line">
                        <span class="slpc-item-id">#{format.number(item.id)}</span>
                        <span class="slpc-plan-name">{item.title}</span>
                        <Badge variant="secondary">{t(TYPE_KEY[item.type])}</Badge>
                        <span class="slpc-muted">{assigneeName(item)}</span>
                      </div>
                      <Show when={props.details?.(item)}>
                        {(detail) => (
                          <dl class="slpc-plan-detail">
                            <div>
                              <dt>{t("factoryPlan.detail.difficulty")}</dt>
                              <dd>
                                {detail().difficulty === null
                                  ? t("factoryPlan.detail.none")
                                  : t(DIFFICULTY_KEY[detail().difficulty ?? "light"])}
                              </dd>
                            </div>
                            <div>
                              <dt>{t("factoryPlan.detail.files")}</dt>
                              <dd>
                                {detail().files.length === 0 ? t("factoryPlan.detail.none") : detail().files.join(", ")}
                              </dd>
                            </div>
                            <div>
                              <dt>{t("factoryPlan.detail.waitsFor")}</dt>
                              <dd>
                                {detail().waitsFor.length === 0
                                  ? t("factoryPlan.detail.none")
                                  : detail().waitsFor.join(", ")}
                              </dd>
                            </div>
                          </dl>
                        )}
                      </Show>
                      <div class="slpc-plan-actions">
                        <Button variant="ghost" size="sm" disabled={props.busy} onClick={() => startEdit(item)}>
                          {t("slpcBoard.plan.edit")}
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={props.busy}
                          onClick={() => void props.onRemove(item)}
                        >
                          {t("slpcBoard.plan.remove")}
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={props.busy}
                          onClick={() => void props.onApprove([item])}
                        >
                          {t("slpcBoard.approval.approve")}
                        </Button>
                      </div>
                      <details class="slpc-plan-criteria">
                        <summary>{t("slpcBoard.plan.criteria")}</summary>
                        <p>
                          {item.acceptanceCriteria === "" ? t("slpcBoard.plan.noCriteria") : item.acceptanceCriteria}
                        </p>
                      </details>
                    </div>
                  }
                >
                  <form class="slpc-form slpc-plan-edit" onSubmit={(event) => void saveEdit(event, item)}>
                    <Field label={t("slpcBoard.field.title")} required>
                      <Input
                        value={draft.title}
                        maxlength={SLPC_LIMITS.title}
                        required
                        onValueChange={(value) =>
                          setDraft((state) => {
                            state.title = value;
                          })
                        }
                      />
                    </Field>
                    <Field label={t("slpcBoard.field.acceptanceCriteria")}>
                      <Textarea
                        value={draft.acceptanceCriteria}
                        onValueChange={(value) =>
                          setDraft((state) => {
                            state.acceptanceCriteria = value;
                          })
                        }
                      />
                    </Field>
                    <Field label={t("slpcBoard.filter.owner")}>
                      <NativeSelect
                        value={draft.assigneeAgentId ?? ""}
                        onChange={(event) =>
                          setDraft((state) => {
                            const value = event.currentTarget.value;
                            state.assigneeAgentId = value === "" ? null : value;
                          })
                        }
                      >
                        <option value="">{t("slpcBoard.owner.none")}</option>
                        <For each={props.members}>
                          {(member) => (
                            <option value={member.id} selected={draft.assigneeAgentId === member.id}>
                              {member.name}
                            </option>
                          )}
                        </For>
                      </NativeSelect>
                    </Field>
                    <Field label={t("slpcBoard.field.holderName")}>
                      <Input
                        value={draft.assigneeLabel}
                        maxlength={SLPC_LIMITS.label}
                        onValueChange={(value) =>
                          setDraft((state) => {
                            state.assigneeLabel = value;
                          })
                        }
                      />
                    </Field>
                    <div class="slpc-form-actions">
                      <Button variant="ghost" size="sm" onClick={() => setEditingId(null)}>
                        {t("common.cancel")}
                      </Button>
                      <Button type="submit" size="sm" disabled={props.busy || !canSavePlanDraft(draft)}>
                        {t("slpcBoard.sheet.save")}
                      </Button>
                    </div>
                  </form>
                </Show>
                <Show when={props.rowErrors[item.id]}>
                  {(message) => (
                    <p class="slpc-sheet-error" role="alert">
                      {message()}
                    </p>
                  )}
                </Show>
              </li>
            )}
          </For>
        </ul>
      </Show>
      <Show when={props.items.length > 0}>
        <form class="slpc-plan-ask" onSubmit={(event) => void sendRequest(event)}>
          <Field label={t("slpcBoard.plan.askLabel")}>
            <Textarea value={request()} maxlength={SLPC_LIMITS.text} onValueChange={(value) => setRequest(value)} />
          </Field>
          <div class="slpc-form-actions">
            <Button type="submit" variant="outline" size="sm" disabled={props.busy || request().trim() === ""}>
              {t("slpcBoard.plan.ask")}
            </Button>
          </div>
        </form>
      </Show>
    </section>
  );
}
