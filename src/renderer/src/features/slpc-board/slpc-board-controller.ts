import {
  SLPC_STATES,
  type SlpcApplyResult,
  type SlpcChange,
  type SlpcDepartmentCounts,
  type SlpcItemDetail,
  type SlpcItemFilter,
  type SlpcItemPage,
  type SlpcItemsInput,
  type SlpcListItem,
  type SlpcOverview,
  type SlpcState,
} from "@brewbot/contracts/ipc";
import {
  EMPTY_SLPC_FILTER,
  pageCount,
  type SlpcBoardFilter,
  type SlpcBoardStatus,
} from "@brewbot/ui/features/slpc-board/slpc-board-model";
import { createSignal } from "solid-js";
import type { SlpcBoardHost } from "./slpc-board-port";

export type SlpcBoardPort = Pick<SlpcBoardHost, "overview" | "items" | "item" | "apply" | "onChanged">;

const EMPTY_COUNTS: Record<SlpcState, number> = {
  New: 0,
  Accepted: 0,
  Active: 0,
  Resolved: 0,
  Closed: 0,
  Blocked: 0,
  Removed: 0,
};

export function toItemsInput(filter: SlpcBoardFilter, page: number): SlpcItemsInput {
  const itemFilter: SlpcItemFilter = {};
  if (filter.state !== null) itemFilter.state = filter.state;
  if (filter.type !== null) itemFilter.type = filter.type;
  if (filter.role !== null) itemFilter.role = filter.role;
  if (filter.assigneeAgentId !== null) itemFilter.assigneeAgentId = filter.assigneeAgentId;
  if (filter.channelId !== null) itemFilter.channelId = filter.channelId;
  if (filter.parentId !== null) itemFilter.parentId = filter.parentId;
  if (filter.approval) itemFilter.approval = "pending";
  const text = filter.text.trim();
  if (text !== "") itemFilter.text = text;
  return { filter: itemFilter, page };
}

interface BoardLoad {
  overview: Pick<SlpcOverview, "stateCounts" | "pendingApproval"> & Partial<Pick<SlpcOverview, "departments">>;
  result: SlpcItemPage;
}

const lastLoads = new WeakMap<SlpcBoardPort, Map<string, BoardLoad>>();

export function createSlpcBoardController(
  port: SlpcBoardPort,
  initialFilter: SlpcBoardFilter = EMPTY_SLPC_FILTER,
  options: { allPages?: boolean } = {},
) {
  const firstKey = JSON.stringify(toItemsInput(initialFilter, 1));
  const known = lastLoads.get(port)?.get(firstKey);
  const [stateCounts, setStateCounts] = createSignal<Record<SlpcState, number>>(
    known?.overview.stateCounts ?? EMPTY_COUNTS,
  );
  const [pendingApproval, setPendingApproval] = createSignal(known?.overview.pendingApproval ?? 0);
  const [departments, setDepartments] = createSignal<readonly SlpcDepartmentCounts[]>(
    known?.overview.departments ?? [],
  );
  const [items, setItems] = createSignal<readonly SlpcListItem[]>(known?.result.items ?? []);
  const [total, setTotal] = createSignal(known?.result.total ?? 0);
  const [page, setPageNumber] = createSignal(1);
  const [filter, setFilterValue] = createSignal<SlpcBoardFilter>(initialFilter);
  const [status, setStatus] = createSignal<SlpcBoardStatus>(known ? "ready" : "loading");
  const [error, setError] = createSignal<unknown>();
  const [selectedId, setSelectedId] = createSignal<number | null>(null);
  const [detail, setDetail] = createSignal<SlpcItemDetail | null>(null);
  const [busy, setBusy] = createSignal(false);
  const [actionError, setActionError] = createSignal<unknown>();
  let disposed = false;
  let loadRun = 0;
  let detailRun = 0;

  async function counts(channelId: string | null): Promise<BoardLoad["overview"]> {
    if (channelId === null) return port.overview();
    const count = async (extra: SlpcItemFilter) =>
      (await port.items({ filter: { channelId, ...extra }, page: 1 })).total;
    const [waiting, ...totals] = await Promise.all([
      count({ approval: "pending" }),
      ...SLPC_STATES.map((state) => count({ state })),
    ]);
    const byState = { ...EMPTY_COUNTS };
    SLPC_STATES.forEach((state, index) => {
      byState[state] = totals[index] ?? 0;
    });
    return { stateCounts: byState, pendingApproval: waiting ?? 0 };
  }

  async function allItemPages(first: SlpcItemPage, request: SlpcItemsInput): Promise<SlpcItemPage> {
    const rest = await Promise.all(
      Array.from({ length: pageCount(first.total) - 1 }, (_, index) => port.items({ ...request, page: index + 2 })),
    );
    return { ...first, items: [first.items, ...rest.map((page) => page.items)].flat() };
  }

  async function reload(): Promise<void> {
    const run = ++loadRun;
    // shortcut: one microtask keeps the first load out of the component body's owned scope (R-SB-13); upgrade to an explicit ownedWrite only if ordering matters.
    await Promise.resolve();
    if (disposed || run !== loadRun) return;
    if (status() !== "ready") setStatus("loading");
    try {
      const request = toItemsInput(filter(), page());
      const [overview, first] = await Promise.all([counts(filter().channelId), port.items(request)]);
      if (disposed || run !== loadRun) return;
      const result = options.allPages ? await allItemPages(first, request) : first;
      if (disposed || run !== loadRun) return;
      const lastPage = pageCount(result.total);
      if (result.page > lastPage) return setPage(lastPage);
      if (JSON.stringify(request) === firstKey) {
        const loads = lastLoads.get(port) ?? new Map<string, BoardLoad>();
        lastLoads.set(port, loads.set(firstKey, { overview, result }));
      }
      setStateCounts(overview.stateCounts);
      setPendingApproval(overview.pendingApproval);
      setDepartments(overview.departments ?? []);
      setItems(result.items);
      setTotal(result.total);
      setPageNumber(result.page);
      setError(undefined);
      setStatus("ready");
    } catch (caught) {
      if (disposed || run !== loadRun) return;
      setError(caught);
      setStatus("error");
    }
  }

  async function loadDetail(itemId = selectedId()): Promise<void> {
    const run = ++detailRun;
    if (itemId === null) {
      setDetail(null);
      return;
    }
    try {
      const next = await port.item(itemId);
      if (disposed || run !== detailRun) return;
      setDetail(next);
    } catch (caught) {
      if (!disposed && run === detailRun) setActionError(caught);
    }
  }

  function select(id: number | null): void {
    setSelectedId(id);
    setDetail(null);
    setActionError(undefined);
    void loadDetail(id);
  }

  function setFilter(next: SlpcBoardFilter): void {
    setFilterValue(next);
    setPageNumber(1);
    void reload();
  }

  function setPage(next: number): void {
    setPageNumber(next);
    void reload();
  }

  async function apply(change: SlpcChange): Promise<SlpcApplyResult | null> {
    setBusy(true);
    setActionError(undefined);
    try {
      const result = await port.apply(change);
      if (disposed) return result;
      void reload();
      const opensNew = change.kind === "create" || change.kind === "intake";
      if (opensNew && result.itemId !== null) select(result.itemId);
      else void loadDetail();
      return result;
    } catch (caught) {
      if (!disposed) setActionError(caught);
      return null;
    } finally {
      if (!disposed) setBusy(false);
    }
  }

  const stopListening = port.onChanged(() => {
    void reload();
    void loadDetail();
  });
  void reload();

  function dispose(): void {
    disposed = true;
    stopListening();
  }

  return {
    stateCounts,
    pendingApproval,
    departments,
    items,
    total,
    page,
    filter,
    status,
    error,
    selected: selectedId,
    detail,
    busy,
    actionError,
    reload,
    retry: reload,
    setFilter,
    setPage,
    select,
    apply,
    dispose,
  };
}
