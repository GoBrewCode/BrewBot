import {
  SLPC_PRIORITIES,
  SLPC_SEVERITIES,
  type SlpcChange,
  type SlpcItemDetail,
  type SlpcSeverity,
  type SlpcState,
  type SlpcWorkItem,
} from "@brewbot/contracts/ipc";
import { Badge, Button, Field, IconButton, Input, NativeSelect, Textarea, TriangleAlert, X } from "@brewbot/ui";
import { useText } from "@brewbot/ui/text";
import { createEffect, createStore, For, Show } from "solid-js";
import { usageCompact, usageCost } from "../usage/usage-format";
import { SlpcInterventionForm } from "./SlpcInterventionForm";
import { SlpcReviewPanel } from "./SlpcReviewPanel";
import { SlpcTimeline } from "./SlpcTimeline";
import {
  awaitsApproval,
  buildAssignChange,
  buildUpdateChange,
  canSaveDetail,
  doneChildren,
  draftFromItem,
  needsAttention,
  PRIORITY_KEY,
  pickOption,
  type SlpcBoardAgent,
  type SlpcDetailDraft,
  type SlpcGroupChoice,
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
  readOnly?: boolean | undefined;
  agents: readonly SlpcBoardAgent[];
  parents: readonly SlpcParentChoice[];
  groups?: readonly SlpcGroupChoice[];
  busy: boolean;
  error?: unknown;
  onClose: () => void;
  onApply: (change: SlpcChange) => Promise<unknown> | undefined;
  onOpenGroup?: (channelId: string) => void;
  onOpenTask?: (channelId: string, rootTaskId: string) => void;
  onApprove?: (item: SlpcWorkItem) => void;
  onSelectItem?: (id: number) => void;
  onDelete?: (item: SlpcWorkItem) => void;
  onResume?: (taskId: string) => void;
}

export function SlpcSheet(props: SlpcSheetProps) {
  return (
    <Show when={props.detail?.item.id} keyed>
      {(itemId) => <SheetFrame sheet={props} itemId={itemId} />}
    </Show>
  );
}

const DRAFT_KEYS = [
  "title",
  "description",
  "acceptanceCriteria",
  "priority",
  "severity",
  "parentId",
  "worktreePath",
  "worktreeBranch",
  "specPath",
] as const satisfies readonly (keyof SlpcDetailDraft)[];

function SheetFrame(props: { sheet: SlpcSheetProps; itemId: number }) {
  const { t } = useText();
  const initial = props.sheet.detail;
  if (initial === null) throw new Error("SlpcSheet mounted without an item");
  const detail = () => props.sheet.detail ?? initial;
  return (
    <aside
      class="slpc-sheet"
      onKeyDown={(event) => {
        if (event.key === "Escape") props.sheet.onClose();
      }}
    >
      <header class="slpc-sheet-header">
        <Badge variant="secondary">{t(TYPE_KEY[detail().item.type])}</Badge>
        <span class="slpc-sheet-id">#{detail().item.id}</span>
        <IconButton
          label={t("slpcBoard.sheet.close")}
          variant="ghost"
          size="icon-sm"
          onClick={() => props.sheet.onClose()}
        >
          <X aria-hidden="true" />
        </IconButton>
      </header>
      <SheetBody
        detail={detail}
        agents={props.sheet.agents}
        parents={props.sheet.parents}
        groups={props.sheet.groups}
        busy={props.sheet.busy}
        error={props.sheet.error}
        onApply={props.sheet.onApply}
        onOpenGroup={props.sheet.onOpenGroup}
        onOpenTask={props.sheet.onOpenTask}
        onApprove={props.sheet.onApprove}
        onSelectItem={props.sheet.onSelectItem}
        onDelete={props.sheet.onDelete}
        onResume={props.sheet.onResume}
      />
    </aside>
  );
}

function SheetBody(props: Omit<SlpcSheetProps, "detail" | "onClose"> & { detail: () => SlpcItemDetail }) {
  const { t, errorMessage, format } = useText();
  const detail = () => props.detail();
  const item = () => detail().item;
  const [draft, setDraft] = createStore<SlpcDetailDraft>(draftFromItem(item()));
  const holderOf = (source: SlpcWorkItem) => ({
    agentId: source.assigneeAgentId ?? "",
    name: source.assigneeLabel ?? "",
  });
  const [holder, setHolder] = createStore(holderOf(item()));
  const draftTouched = new Set<keyof SlpcDetailDraft>();
  let holderTouched = false;
  function edit<K extends keyof SlpcDetailDraft>(key: K, value: SlpcDetailDraft[K]) {
    draftTouched.add(key);
    takeOver(key, value);
  }
  function takeOver<K extends keyof SlpcDetailDraft>(key: K, value: SlpcDetailDraft[K]) {
    setDraft((d) => {
      d[key] = value;
    });
  }
  function editHolder(key: "agentId" | "name", value: string) {
    holderTouched = true;
    setHolder((d) => {
      d[key] = value;
    });
  }
  let synced = item();
  createEffect(item, (next) => {
    if (next === synced) return;
    synced = next;
    const fresh = draftFromItem(next);
    for (const key of DRAFT_KEYS) {
      if (!draftTouched.has(key)) takeOver(key, fresh[key]);
    }
    if (!holderTouched) {
      setHolder((d) => {
        Object.assign(d, holderOf(next));
      });
    }
  });
  const change = () => buildUpdateChange(item(), draft);
  const parentChoices = () => {
    const known = props.parents
      .filter((parent) => parent.id !== item().id)
      .map(({ id, title }) => ({ id, label: `#${id} ${title}` }));
    const current = item().parentId;
    return current === null || known.some((parent) => parent.id === current)
      ? known
      : [{ id: current, label: `#${current}` }, ...known];
  };
  const groupName = () => (props.groups ?? []).find((group) => group.id === item().channelId)?.name;
  const openTaskTarget = () => {
    const { channelId, rootTaskId } = item();
    return channelId !== null && rootTaskId !== null ? { channelId, rootTaskId } : null;
  };
  const approvedAt = () => {
    const value = item().approvedAt;
    return value === null ? null : format.date(new Date(value), { dateStyle: "medium", timeStyle: "short" });
  };

  const save = (event: SubmitEvent) => {
    event.preventDefault();
    const next = change();
    if (props.busy || next === null || !canSaveDetail(draft)) return;
    const sent = [...draftTouched].map((key) => [key, draft[key]] as const);
    void Promise.resolve(props.onApply(next)).then((result) => {
      if (result === null || result === undefined) return;
      for (const [key, value] of sent) {
        if (draft[key] === value) draftTouched.delete(key);
      }
    });
  };
  const assign = () => {
    const { agentId, name } = holder;
    void Promise.resolve(props.onApply(buildAssignChange(item().id, agentId || null, name))).then((result) => {
      if (result === null || result === undefined) return;
      if (holder.agentId === agentId && holder.name === name) holderTouched = false;
    });
  };

  return (
    <div class="slpc-sheet-body">
      <Show when={props.readOnly !== true}>
        <Show when={detail().review}>
          {(review) => <SlpcReviewPanel item={item()} review={review()} busy={props.busy} onApply={props.onApply} />}
        </Show>
      </Show>
      <Show when={props.error}>
        <p class="slpc-sheet-error" role="alert">
          {errorMessage(props.error, t("slpcBoard.sheet.error"))}
        </p>
      </Show>
      <Show when={item().interruptedTaskId}>
        {(taskId) => (
          <>
            <p class="slpc-sheet-warning" role="status">
              <TriangleAlert aria-hidden="true" />
              {t("slpcBoard.interrupted.detail")}
            </p>
            <Show when={props.onResume && props.readOnly !== true}>
              <Button variant="outline" size="sm" disabled={props.busy} onClick={() => props.onResume?.(taskId())}>
                {t("slpcBoard.interrupted.resume")}
              </Button>
            </Show>
          </>
        )}
      </Show>
      <Show when={needsAttention(item())}>
        <p class="slpc-sheet-warning" role="status">
          <TriangleAlert aria-hidden="true" />
          {item().taskOutcome === "failed"
            ? t("slpcBoard.attention.failedDetail")
            : t("slpcBoard.attention.cancelledDetail")}
        </p>
      </Show>
      <section class="slpc-holder">
        <h3 class="slpc-section-title">{t("slpcBoard.sheet.group")}</h3>
        <p class="slpc-muted">{groupName() ?? t("slpcBoard.group.none")}</p>
        <Show when={detail().usage}>
          {(usage) => (
            <p class="slpc-muted">
              {t("slpcBoard.usage", {
                tokens: usageCompact(usage().tokens, { t, format }),
                cost: usageCost(usage().costUsd, { t, format }),
              })}
            </p>
          )}
        </Show>
        <div class="slpc-transitions">
          <Show when={item().channelId}>
            {(channelId) => (
              <Button variant="outline" size="sm" onClick={() => props.onOpenGroup?.(channelId())}>
                {t("slpcBoard.sheet.openGroup")}
              </Button>
            )}
          </Show>
          <Show when={openTaskTarget()}>
            {(target) => (
              <Button
                variant="outline"
                size="sm"
                onClick={() => props.onOpenTask?.(target().channelId, target().rootTaskId)}
              >
                {t("slpcBoard.sheet.openTask")}
              </Button>
            )}
          </Show>
        </div>
      </section>
      <Show when={approvedAt() !== null || awaitsApproval(item())}>
        <section class="slpc-holder">
          <h3 class="slpc-section-title">{t("slpcBoard.approval.title")}</h3>
          <Show when={approvedAt()} fallback={<p class="slpc-muted">{t("slpcBoard.approval.waiting")}</p>}>
            {(when) => (
              <p class="slpc-muted">{t("slpcBoard.approval.by", { name: item().approvedBy ?? "", when: when() })}</p>
            )}
          </Show>
          <Show when={awaitsApproval(item()) && props.onApprove && props.readOnly !== true}>
            <div class="slpc-transitions">
              <Button size="sm" disabled={props.busy} onClick={() => props.onApprove?.(item())}>
                {t("slpcBoard.approval.approve")}
              </Button>
            </div>
          </Show>
        </section>
      </Show>
      <Show when={detail().children.length > 0}>
        <section class="slpc-holder">
          <h3 class="slpc-section-title">{t("slpcBoard.children.title")}</h3>
          <p class="slpc-muted">
            {t("slpcBoard.children.done", {
              done: doneChildren(detail().children),
              total: detail().children.length,
            })}
          </p>
          <ul class="slpc-children">
            <For each={detail().children}>
              {(child) => (
                <li>
                  <Button variant="ghost" size="sm" class="slpc-child" onClick={() => props.onSelectItem?.(child.id)}>
                    <span class="slpc-item-id">#{child.id}</span>
                    <span class="slpc-item-title">{child.title}</span>
                    <Badge variant="secondary">{t(STATE_KEY[child.state])}</Badge>
                  </Button>
                </li>
              )}
            </For>
          </ul>
        </section>
      </Show>
      <Show when={props.readOnly !== true}>
        <form class="slpc-form" onSubmit={save}>
          <Field label={t("slpcBoard.field.title")} required>
            <Input value={draft.title} maxlength={200} required onValueChange={(value) => edit("title", value)} />
          </Field>
          <Field label={t("slpcBoard.field.description")}>
            <Textarea value={draft.description} onValueChange={(value) => edit("description", value)} />
          </Field>
          <Field label={t("slpcBoard.field.acceptanceCriteria")}>
            <Textarea value={draft.acceptanceCriteria} onValueChange={(value) => edit("acceptanceCriteria", value)} />
          </Field>
          <Field label={t("slpcBoard.field.priority")}>
            <NativeSelect
              value={draft.priority}
              onChange={(event) =>
                edit("priority", pickOption(SLPC_PRIORITIES, event.currentTarget.value) ?? draft.priority)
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
                onChange={(event) => edit("severity", pickOption(SLPC_SEVERITIES, event.currentTarget.value))}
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
                edit("parentId", event.currentTarget.value === "" ? null : Number(event.currentTarget.value))
              }
            >
              <option value="">{t("slpcBoard.field.parent.none")}</option>
              <For each={parentChoices()}>
                {(parent) => (
                  <option value={String(parent.id)} selected={draft.parentId === parent.id}>
                    {parent.label}
                  </option>
                )}
              </For>
            </NativeSelect>
          </Field>
          <Field label={t("slpcBoard.field.worktreePath")}>
            <Input value={draft.worktreePath} onValueChange={(value) => edit("worktreePath", value)} />
          </Field>
          <Field label={t("slpcBoard.field.worktreeBranch")}>
            <Input value={draft.worktreeBranch} onValueChange={(value) => edit("worktreeBranch", value)} />
          </Field>
          <Field label={t("slpcBoard.field.specPath")}>
            <Input value={draft.specPath} onValueChange={(value) => edit("specPath", value)} />
          </Field>
          <Show when={approvedAt() !== null && change() !== null}>
            <p class="slpc-muted">{t("slpcBoard.approval.changeNeedsReview")}</p>
          </Show>
          <div class="slpc-form-actions">
            <Button type="submit" disabled={props.busy || change() === null || !canSaveDetail(draft)}>
              {t("slpcBoard.sheet.save")}
            </Button>
          </div>
        </form>
      </Show>

      <Show when={props.readOnly !== true}>
        <section class="slpc-holder">
          <h3 class="slpc-section-title">{t("slpcBoard.field.holder")}</h3>
          <Field label={t("slpcBoard.filter.owner")}>
            <NativeSelect value={holder.agentId} onChange={(event) => editHolder("agentId", event.currentTarget.value)}>
              <option value="">{t("slpcBoard.owner.none")}</option>
              <For each={props.agents}>
                {(agent) => (
                  <option value={agent.id} selected={holder.agentId === agent.id}>
                    {agent.name}
                  </option>
                )}
              </For>
            </NativeSelect>
          </Field>
          <Field label={t("slpcBoard.field.holderName")}>
            <Input value={holder.name} onValueChange={(value) => editHolder("name", value)} />
          </Field>
          <Button variant="outline" size="sm" disabled={props.busy} onClick={assign}>
            {t("slpcBoard.field.holder.assign")}
          </Button>
        </section>

        <section class="slpc-holder">
          <h3 class="slpc-section-title">{t("slpcBoard.transition.title")}</h3>
          <Show
            when={detail().allowedNextStates.length > 0}
            fallback={<p class="slpc-muted">{t("slpcBoard.transition.none")}</p>}
          >
            <div class="slpc-transitions">
              <For each={detail().allowedNextStates}>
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
      </Show>

      <Show when={props.onDelete && props.readOnly !== true}>
        <section class="slpc-holder">
          <Button variant="destructive" size="sm" disabled={props.busy} onClick={() => props.onDelete?.(item())}>
            {t("common.delete")}
          </Button>
        </section>
      </Show>

      <SlpcTimeline agents={props.agents} activity={detail().activity} interventions={detail().interventions} />
      <Show when={props.readOnly !== true}>
        <SlpcInterventionForm itemId={item().id} busy={props.busy} onApply={props.onApply} />
      </Show>
    </div>
  );
}
