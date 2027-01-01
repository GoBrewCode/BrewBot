import { type ProjectTaskProgress, SLPC_MAX_ROUNDS, type SlpcChange, type SlpcListItem } from "@brewbot/contracts/ipc";
import { Button, buttonVariants, ChevronDown, Dialog, DropdownMenu, Ellipsis } from "@brewbot/ui";
import { useText } from "@brewbot/ui/text";
import { createMemo, createSignal, For, Show } from "solid-js";
import { SlpcDeleteDialog } from "../../slpc-board/SlpcDeleteDialog";
import { SlpcFilters } from "../../slpc-board/SlpcFilters";
import { Owner, SlpcItemList } from "../../slpc-board/SlpcItemList";
import { beginCardDrag } from "../../slpc-board/slpc-board-drag";
import {
  buildAssignChange,
  EMPTY_SLPC_FILTER,
  PRIORITY_KEY,
  type SlpcBoardAgent,
  type SlpcBoardFilter,
  slpcRoleOf,
  TYPE_KEY,
} from "../../slpc-board/slpc-board-model";
import {
  COLUMN_KEY,
  COLUMN_STATE,
  checkDrop,
  columnOf,
  FACTORY_COLUMNS,
  type FactoryColumn,
  STEP_KEY,
  stepAgrees,
  type TaskProgressMap,
} from "./factory-project-model";

export const COLUMN_PAGE = 20;

export interface FactoryProjectTasksProps {
  tasks: readonly SlpcListItem[];
  progress: TaskProgressMap;
  bots: readonly SlpcBoardAgent[];
  members: readonly SlpcBoardAgent[];
  onOpenTask: (itemId: number) => void;
  onOpenReview: (itemId: number) => void;
  onStopTask: (itemId: number) => void | Promise<void>;
  onResumeTask: (itemId: number) => void | Promise<void>;
  onApply?: (change: SlpcChange) => void | Promise<void>;
  onDropTask?: (itemId: number) => void | Promise<void>;
  onDeleteTask?: (itemId: number) => void | Promise<void>;
}

type Action = (itemId: number) => void | Promise<void>;

function byPosition(a: ProjectTaskProgress | undefined, b: ProjectTaskProgress | undefined): number {
  const left = a?.position ?? Number.POSITIVE_INFINITY;
  const right = b?.position ?? Number.POSITIVE_INFINITY;
  return left === right ? 0 : left < right ? -1 : 1;
}

const toggle = (set: ReadonlySet<number>, id: number): ReadonlySet<number> => {
  const next = new Set(set);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
};

export function FactoryProjectTasks(props: FactoryProjectTasksProps) {
  const { t, format, errorMessage } = useText();
  const [filter, setFilter] = createSignal<SlpcBoardFilter>(EMPTY_SLPC_FILTER);
  const [mode, setMode] = createSignal<"board" | "list">("board");
  const [dragged, setDragged] = createSignal<number | null>(null);
  const [over, setOver] = createSignal<FactoryColumn | null>(null);
  const [note, setNote] = createSignal<string | null>(null);
  const [busy, setBusy] = createSignal<ReadonlySet<number>>(new Set());
  const [failed, setFailed] = createSignal<ReadonlyMap<number, string>>(new Map());
  const [expanded, setExpanded] = createSignal<ReadonlySet<number>>(new Set());
  const [stopFor, setStopFor] = createSignal<number | null>(null);
  const [deleteFor, setDeleteFor] = createSignal<SlpcListItem | null>(null);
  const [shown, setShown] = createSignal<Record<FactoryColumn, number>>({
    todo: COLUMN_PAGE,
    doing: COLUMN_PAGE,
    needsYou: COLUMN_PAGE,
    done: COLUMN_PAGE,
  });
  let justDragged = false;

  const columnById = createMemo(() => {
    const map = new Map<number, FactoryColumn>();
    for (const item of props.tasks) map.set(item.id, columnOf(item, props.progress.get(item.id)));
    return map;
  });
  const matchesFilter = (item: SlpcListItem) => {
    const current = filter();
    return (
      (current.type === null || item.type === current.type) &&
      (current.role === null || slpcRoleOf(item.type) === current.role) &&
      (current.assigneeAgentId === null || item.assigneeAgentId === current.assigneeAgentId) &&
      (current.parentId === null || item.parentId === current.parentId)
    );
  };
  const visible = () => {
    const needle = filter().text.trim().toLowerCase();
    return props.tasks.filter(
      (item) => matchesFilter(item) && (needle === "" || `${item.id} ${item.title}`.toLowerCase().includes(needle)),
    );
  };
  const columnItems = (column: FactoryColumn) =>
    visible()
      .filter((item) => columnById().get(item.id) === column)
      .sort((a, b) => byPosition(props.progress.get(a.id), props.progress.get(b.id)));
  const columnTotal = (column: FactoryColumn) =>
    props.tasks.filter((item) => columnById().get(item.id) === column).length;
  const parents = () =>
    props.tasks
      .filter((item) => item.childTotal > 0)
      .map((item) => ({ id: item.id, title: item.title, type: item.type, channelId: item.channelId }));
  const draggedItem = () => props.tasks.find((item) => item.id === dragged()) ?? null;
  const columnOfState = (state: string) => FACTORY_COLUMNS.find((column) => COLUMN_STATE[column] === state);
  const checkFor = (item: SlpcListItem, column: FactoryColumn) => checkDrop(item, column, props.progress.get(item.id));
  const acceptOf = (column: FactoryColumn): "yes" | "no" | undefined => {
    const item = draggedItem();
    if (item === null) return undefined;
    const check = checkFor(item, column);
    if (check.ok) return "yes";
    return check.reason === null ? undefined : "no";
  };
  const more = (column: FactoryColumn) => Math.max(0, columnItems(column).length - shown()[column]);
  const reasonOf = (item: SlpcListItem, column: FactoryColumn) => {
    const check = checkFor(item, column);
    return check.ok || check.reason === null ? null : t(check.reason);
  };

  async function run(itemId: number, action: Action) {
    setBusy((set) => new Set([...set, itemId]));
    setFailed((map) => new Map([...map].filter(([id]) => id !== itemId)));
    try {
      await action(itemId);
    } catch (error) {
      setFailed((map) => new Map([...map, [itemId, errorMessage(error, t("factoryProject.card.failedFallback"))]]));
    } finally {
      setBusy((set) => new Set([...set].filter((id) => id !== itemId)));
    }
  }

  function dropInto(item: SlpcListItem, column: FactoryColumn) {
    const check = checkFor(item, column);
    if (!check.ok) {
      setNote(check.reason === null ? null : t(check.reason));
      return;
    }
    setNote(null);
    if (check.action === "review") props.onOpenReview(item.id);
    else if (check.action === "open") props.onOpenTask(item.id);
    else void run(item.id, props.onResumeTask);
  }

  function startDrag(item: SlpcListItem, card: HTMLElement, event: PointerEvent) {
    beginCardDrag(event, card, {
      canDrop: (state) => {
        const column = columnOfState(state);
        return column !== undefined && checkFor(item, column).ok;
      },
      onStart: () => {
        justDragged = true;
        setDragged(item.id);
        setNote(null);
      },
      onHover: (state) => {
        const column = columnOfState(state ?? "");
        if (column === undefined) {
          setOver(null);
          return;
        }
        setOver(checkFor(item, column).ok ? column : null);
        setNote(reasonOf(item, column));
      },
      onDrop: (state) => {
        const column = columnOfState(state);
        if (column !== undefined) dropInto(item, column);
      },
      onEnd: () => {
        setDragged(null);
        setOver(null);
        setTimeout(() => {
          justDragged = false;
        }, 0);
      },
    });
  }

  function renderCard(item: SlpcListItem, column: FactoryColumn) {
    const progress = () => props.progress.get(item.id);
    const isBusy = () => busy().has(item.id);
    const stopped = () => progress()?.step === "stopped" || progress()?.step === "blocked";
    const menuReview = () => progress()?.reviewable === true || column === "done";
    return (
      <li class="fp-card" data-dragging={dragged() === item.id ? "" : undefined}>
        <Button
          variant="ghost"
          class="fp-card-main"
          data-task-id={item.id}
          onPointerDown={(event: PointerEvent) => {
            const card = event.currentTarget instanceof HTMLElement ? event.currentTarget.closest("li") : null;
            if (card) startDrag(item, card, event);
          }}
          onClick={() => {
            if (!justDragged) props.onOpenTask(item.id);
          }}
        >
          <span class="fp-card-id">#{item.id}</span>
          <span class="fp-card-title">{item.title}</span>
          <span class="fp-card-tags">
            <span class="fp-pill">{t(TYPE_KEY[item.type])}</span>
            <span class="fp-pill">{t(PRIORITY_KEY[item.priority])}</span>
          </span>
          <Owner item={item} agents={props.bots} />
          <Show when={progress()}>
            {(entry) => (
              <Show when={stepAgrees(column, entry().step)}>
                <span class="fp-card-step">
                  {t(STEP_KEY[entry().step])}
                  <Show when={entry().round > 1}>
                    <span class="fp-card-round">
                      {" · "}
                      {t("factoryProject.card.roundOf", {
                        round: format.number(entry().round),
                        max: format.number(SLPC_MAX_ROUNDS),
                      })}
                    </span>
                  </Show>
                </span>
              </Show>
            )}
          </Show>
          <Show when={progress()}>
            {(entry) => (
              <span class="fp-card-diff">
                <span class="fp-add">+{entry().added === null ? "--" : format.number(entry().added ?? 0)}</span>{" "}
                <span class="fp-del">−{entry().removed === null ? "--" : format.number(entry().removed ?? 0)}</span>
              </span>
            )}
          </Show>
        </Button>
        <Show when={progress()?.reason}>
          {(reason) => (
            <Button
              variant="ghost"
              size="xs"
              class="fp-card-reason"
              aria-expanded={expanded().has(item.id) ? "true" : "false"}
              onClick={() => setExpanded((set) => toggle(set, item.id))}
            >
              {reason()}
            </Button>
          )}
        </Show>
        <Show when={progress()}>
          {(entry) => (
            <p class="fp-card-meta">
              <Show when={entry().position !== null}>
                <span>{t("factoryProject.card.position", { position: format.number(entry().position ?? 0) })}</span>
              </Show>
              <span>
                {t("factoryProject.card.usage", {
                  tokens: entry().tokens === null ? "--" : format.number(entry().tokens ?? 0),
                  cost: entry().costUsd === null ? "--" : format.currencyUsd(entry().costUsd ?? 0),
                })}
              </span>
            </p>
          )}
        </Show>
        <Show when={isBusy()}>
          <p class="fp-card-status" role="status">
            {t("factoryProject.sending")}
          </p>
        </Show>
        <Show when={failed().get(item.id)}>
          {(message) => (
            <p class="fp-card-error" role="alert">
              {t("factoryProject.card.failed", { message: message() })}
            </p>
          )}
        </Show>
        <Show when={column === "needsYou" || (column === "todo" && progress()?.step === "notApproved")}>
          <div class="fp-card-actions">
            <Show when={progress()?.reviewable === true && column === "needsYou"}>
              <Button size="xs" class="fp-card-review" disabled={isBusy()} onClick={() => props.onOpenReview(item.id)}>
                {t("factoryProject.card.review")}
              </Button>
            </Show>
            <Show when={stopped()}>
              <Button
                size="xs"
                class="fp-card-review"
                disabled={isBusy()}
                onClick={() => void run(item.id, props.onResumeTask)}
              >
                {t("factoryProject.continue")}
              </Button>
            </Show>
            <Button variant="outline" size="xs" class="fp-card-review" onClick={() => props.onOpenTask(item.id)}>
              {t("factoryProject.card.openTask")}
            </Button>
          </div>
        </Show>
        <DropdownMenu.Root placement="bottom-end" gutter={4} modal={false}>
          <DropdownMenu.Trigger
            class={`${buttonVariants({ variant: "ghost", size: "icon-sm" })} fp-card-menu`}
            aria-label={t("factoryProject.card.menu")}
          >
            <Ellipsis aria-hidden="true" />
            <ChevronDown aria-hidden="true" class="fp-card-menu-arrow" />
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content>
              <Show when={column === "doing"}>
                <DropdownMenu.Item onSelect={() => setStopFor(item.id)}>
                  {t("factoryProject.card.stop")}
                </DropdownMenu.Item>
              </Show>
              <Show when={column === "needsYou" && stopped()}>
                <DropdownMenu.Item onSelect={() => void run(item.id, props.onResumeTask)}>
                  {t("factoryProject.continue")}
                </DropdownMenu.Item>
              </Show>
              <Show when={menuReview()}>
                <DropdownMenu.Item onSelect={() => props.onOpenReview(item.id)}>
                  {t("factoryProject.card.openReview")}
                </DropdownMenu.Item>
              </Show>
              <DropdownMenu.Item onSelect={() => props.onOpenTask(item.id)}>
                {t("factoryProject.card.openTask")}
              </DropdownMenu.Item>
              <Show when={props.onApply !== undefined && item.allowedNextStates.includes("Closed")}>
                <DropdownMenu.Item
                  onSelect={() =>
                    void run(item.id, () => props.onApply?.({ kind: "transition", itemId: item.id, state: "Closed" }))
                  }
                >
                  {t("factoryProject.card.archive")}
                </DropdownMenu.Item>
              </Show>
              <Show when={props.onApply !== undefined}>
                <For each={props.members.filter((bot) => bot.id !== item.assigneeAgentId)}>
                  {(bot) => (
                    <DropdownMenu.Item
                      onSelect={() =>
                        void run(item.id, () => props.onApply?.(buildAssignChange(item.id, bot.id, bot.name)))
                      }
                    >
                      {t("factoryProject.card.assignTo", { name: bot.name })}
                    </DropdownMenu.Item>
                  )}
                </For>
              </Show>
              <Show when={props.onDropTask !== undefined && item.allowedNextStates.includes("Removed")}>
                <DropdownMenu.Item onSelect={() => void run(item.id, () => props.onDropTask?.(item.id))}>
                  {t("slpcBoard.menu.drop")}
                </DropdownMenu.Item>
              </Show>
              <Show when={props.onDeleteTask !== undefined}>
                <DropdownMenu.Item class="slpc-menu-danger" onSelect={() => setDeleteFor(item)}>
                  {t("common.delete")}
                </DropdownMenu.Item>
              </Show>
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
      </li>
    );
  }

  return (
    <div class="fp-tasks">
      <div class="fp-section-head">
        <h3 class="fp-section-title">{t("factoryProject.tasks.heading")}</h3>
        <span class="fp-grow" />
        <fieldset class="fp-segment">
          <legend class="fp-sr-only">{t("factoryProject.tasks.view")}</legend>
          <Button
            variant="ghost"
            size="sm"
            aria-pressed={mode() === "board" ? "true" : "false"}
            onClick={() => setMode("board")}
          >
            {t("factoryProject.tasks.board")}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            aria-pressed={mode() === "list" ? "true" : "false"}
            onClick={() => setMode("list")}
          >
            {t("factoryProject.tasks.list")}
          </Button>
        </fieldset>
        <SlpcFilters
          filter={filter()}
          searchPlaceholder={t("factoryProject.tasks.search")}
          agents={props.bots}
          parents={parents()}
          onFilterChange={(next) => setFilter(next)}
        />
      </div>

      <div class="fp-tasks-body">
        <Show when={props.tasks.length > 0} fallback={<p class="fp-muted fp-pad">{t("factoryProject.tasks.empty")}</p>}>
          <Show when={note()}>
            {(text) => (
              <p class="fp-drop-note" role="status">
                {text()}
              </p>
            )}
          </Show>
          <Show when={mode() === "board"}>
            <div class="fp-board">
              <For each={FACTORY_COLUMNS}>
                {(column) => (
                  <section
                    class="fp-column"
                    data-board-state={COLUMN_STATE[column]}
                    data-accept={acceptOf(column)}
                    data-over={over() === column ? "" : undefined}
                    aria-label={t(COLUMN_KEY[column])}
                  >
                    <header class="fp-column-head">
                      <span>{t(COLUMN_KEY[column])}</span>
                      <span class="fp-count">{format.number(columnTotal(column))}</span>
                    </header>
                    <ul class="fp-column-cards">
                      <For each={columnItems(column).slice(0, shown()[column])}>
                        {(item) => renderCard(item, column)}
                      </For>
                    </ul>
                    <Show when={more(column) > 0}>
                      <Button
                        variant="outline"
                        size="xs"
                        class="fp-more"
                        onClick={() => setShown({ ...shown(), [column]: shown()[column] + COLUMN_PAGE })}
                      >
                        {t("factoryProject.card.more", { count: format.number(Math.min(COLUMN_PAGE, more(column))) })}
                      </Button>
                    </Show>
                    <Show when={columnItems(column).length === 0}>
                      <p class="fp-muted">{t("factoryProject.tasks.columnEmpty")}</p>
                    </Show>
                  </section>
                )}
              </For>
            </div>
          </Show>
          <Show when={mode() === "list"}>
            <SlpcItemList
              items={visible()}
              total={visible().length}
              page={1}
              agents={props.bots}
              groups={[]}
              onPage={() => undefined}
              onSelectItem={props.onOpenTask}
            />
          </Show>
        </Show>
      </div>

      <Dialog.Root open={stopFor() !== null} onOpenChange={(open) => !open && setStopFor(null)}>
        <Dialog.Portal>
          <Dialog.Overlay class="ui-confirm-dialog-overlay">
            <Dialog.Content as="section" class="ui-confirm-dialog" aria-label={t("factoryProject.stop.title")}>
              <p>{t("factoryProject.stop.body")}</p>
              <div class="fp-dialog-foot">
                <Button variant="outline" onClick={() => setStopFor(null)}>
                  {t("factoryProject.stop.cancel")}
                </Button>
                <Button
                  onClick={() => {
                    const id = stopFor();
                    setStopFor(null);
                    if (id !== null) void run(id, props.onStopTask);
                  }}
                >
                  {t("factoryProject.stop.confirm")}
                </Button>
              </div>
            </Dialog.Content>
          </Dialog.Overlay>
        </Dialog.Portal>
      </Dialog.Root>

      <Show when={deleteFor()} keyed>
        {(item) => (
          <SlpcDeleteDialog
            item={item}
            subItems={item.childTotal}
            busy={false}
            onCancel={() => setDeleteFor(null)}
            onConfirm={() => {
              setDeleteFor(null);
              void run(item.id, () => props.onDeleteTask?.(item.id));
            }}
          />
        )}
      </Show>
    </div>
  );
}
