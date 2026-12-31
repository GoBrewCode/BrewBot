import type { OpenFactoryRun } from "@brewbot/contracts/ipc";
import { decodeOpenFactoryReport, type OpenFactoryReport } from "@brewbot/ui/features/openfactory/openfactory-model";
import { currentText } from "@brewbot/ui/text";
import { createEffect, createSignal } from "solid-js";
import type { OpenFactoryHost } from "./openfactory-port";

export type OpenFactoryRunView = Omit<OpenFactoryRun, "report"> & { report: OpenFactoryReport };

const MAX_RUNS = 100;

function withReport(run: OpenFactoryRun): OpenFactoryRunView {
  return { ...run, report: decodeOpenFactoryReport(run.report) };
}

export function createOpenFactoryRuns(host: () => OpenFactoryHost | undefined): OpenFactoryRuns {
  const { t, errorMessage } = currentText();
  const [runs, setRuns] = createSignal<OpenFactoryRunView[]>([]);
  const [selectedId, setSelectedId] = createSignal<number | null>(null);
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);
  let generation = 0;
  const disposed = false;

  const load = () => {
    const current = host();
    if (!current) return;
    const request = ++generation;
    current
      .list()
      .then((loaded) => {
        if (disposed || request !== generation) return;
        const next = loaded.slice(0, MAX_RUNS).map(withReport);
        setRuns(next);
        setSelectedId(next[0]?.runId ?? null);
      })
      .catch(() => undefined);
  };

  createEffect(
    () => host(),
    (current, previous) => {
      if (current === previous) return;
      generation += 1;
      setRuns([]);
      setSelectedId(null);
      setError(null);
      if (current) load();
    },
  );
  load();

  const run = async () => {
    const current = host();
    if (!current || busy()) return;
    setBusy(true);
    setError(null);
    try {
      const saved = await current.chooseFolderAndRun();
      if (disposed) return;
      if (saved) {
        const added = withReport(saved);
        setRuns((existing) => [added, ...existing.filter((entry) => entry.runId !== added.runId)].slice(0, MAX_RUNS));
        setSelectedId(added.runId);
      }
    } catch (caught) {
      if (!disposed) setError(errorMessage(caught, t("openfactory.run.failed")));
    } finally {
      if (!disposed) setBusy(false);
    }
  };

  const selected = () => runs().find((entry) => entry.runId === selectedId()) ?? null;

  return {
    runs,
    selectedId,
    selected,
    busy,
    error,
    select: setSelectedId,
    run,
  };
}

export interface OpenFactoryRuns {
  runs: () => readonly OpenFactoryRunView[];
  selectedId: () => number | null;
  selected: () => OpenFactoryRunView | null;
  busy: () => boolean;
  error: () => string | null;
  select: (runId: number) => void;
  run: () => Promise<void>;
}
