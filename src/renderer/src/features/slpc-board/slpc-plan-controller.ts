import type { SlpcWorkItem } from "@brewbot/contracts/ipc";
import {
  approveEntries,
  buildPlanChanges,
  type SlpcPlanDraft,
  settleApprove,
} from "@brewbot/ui/features/slpc-board/slpc-board-model";
import { currentText } from "@brewbot/ui/text";
import { createSignal } from "solid-js";
import type { SlpcBoardHost } from "./slpc-board-port";

export type SlpcPlanPort = Pick<
  SlpcBoardHost,
  "items" | "apply" | "dropItem" | "approve" | "askForChanges" | "onChanged"
>;

function errorText(error: unknown): string {
  const text = currentText();
  return text.errorMessage(error, text.t("slpcBoard.sheet.error"));
}

export function createSlpcPlan(port: SlpcPlanPort, channelId: string) {
  const [items, setItems] = createSignal<readonly SlpcWorkItem[]>([]);
  const [loading, setLoading] = createSignal(true);
  const [loadError, setLoadError] = createSignal<unknown>();
  const [busy, setBusy] = createSignal(false);
  const [rowErrors, setRowErrors] = createSignal<Readonly<Record<number, string>>>({});
  const [notice, setNotice] = createSignal<string | null>(null);
  let disposed = false;
  let loadRun = 0;

  async function load(): Promise<void> {
    const run = ++loadRun;
    await Promise.resolve();
    if (disposed || run !== loadRun) return;
    try {
      const all: SlpcWorkItem[] = [];
      let total = 0;
      for (let page = 1; ; page += 1) {
        const result = await port.items({ filter: { channelId, approval: "pending" }, page });
        if (disposed || run !== loadRun) return;
        all.push(...result.items);
        total = result.total;
        if (result.items.length === 0 || all.length >= total) break;
      }
      setItems(all);
      setLoadError(undefined);
    } catch (caught) {
      if (disposed || run !== loadRun) return;
      setLoadError(caught);
    } finally {
      if (!disposed && run === loadRun) setLoading(false);
    }
  }

  function replaceItem(next: SlpcWorkItem): void {
    setItems((current) => current.map((item) => (item.id === next.id ? next : item)));
  }

  function setRowError(itemId: number, message: string | null): void {
    setRowErrors((current) => {
      const next = { ...current };
      if (message === null) delete next[itemId];
      else next[itemId] = message;
      return next;
    });
  }

  async function edit(item: SlpcWorkItem, draft: SlpcPlanDraft): Promise<boolean> {
    if (busy()) return false;
    const { update, assign } = buildPlanChanges(item, draft);
    if (update === null && assign === null) return true;
    setBusy(true);
    try {
      let current = item;
      if (update !== null) current = (await port.apply(update)).item ?? current;
      if (assign !== null) current = (await port.apply(assign)).item ?? current;
      if (disposed) return true;
      replaceItem(current);
      setRowError(item.id, null);
      return true;
    } catch (caught) {
      if (!disposed) setRowError(item.id, errorText(caught));
      return false;
    } finally {
      if (!disposed) setBusy(false);
    }
  }

  async function remove(item: SlpcWorkItem): Promise<void> {
    if (busy()) return;
    setBusy(true);
    try {
      await port.dropItem(item.id);
      if (disposed) return;
      setItems((current) => current.filter((candidate) => candidate.id !== item.id));
      setRowError(item.id, null);
    } catch (caught) {
      if (!disposed) setRowError(item.id, errorText(caught));
    } finally {
      if (!disposed) setBusy(false);
    }
  }

  async function approve(shown: readonly SlpcWorkItem[]): Promise<void> {
    if (busy() || shown.length === 0) return;
    setBusy(true);
    try {
      const result = await port.approve({ channelId, items: approveEntries(shown) });
      if (disposed) return;
      const settled = settleApprove(shown, result);
      setItems(settled.items);
      setRowErrors(
        Object.fromEntries(Object.entries(settled.errors).map(([id, code]) => [id, currentText().sourceText(code)])),
      );
      const approved = shown.length - Object.keys(settled.errors).length;
      setNotice(currentText().t("slpcBoard.plan.approved", { count: approved }));
    } catch (caught) {
      if (!disposed) setNotice(errorText(caught));
    } finally {
      if (!disposed) setBusy(false);
    }
  }

  async function askForChanges(text: string): Promise<boolean> {
    if (busy()) return false;
    setBusy(true);
    try {
      await port.askForChanges({ channelId, text });
      if (!disposed) setNotice(currentText().t("slpcBoard.plan.asked"));
      return true;
    } catch (caught) {
      if (!disposed) setNotice(errorText(caught));
      return false;
    } finally {
      if (!disposed) setBusy(false);
    }
  }

  const stopListening = port.onChanged(() => void load());
  void load();

  return {
    items,
    loading,
    loadError,
    busy,
    rowErrors,
    notice,
    reload: load,
    edit,
    remove,
    approve,
    askForChanges,
    dispose(): void {
      disposed = true;
      stopListening();
    },
  };
}

export type SlpcPlan = ReturnType<typeof createSlpcPlan>;
