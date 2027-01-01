import type { OpenFactoryRunView } from "@brewbot/ui/features/openfactory/OpenFactoryView";
import { decodeOpenFactoryReport } from "@brewbot/ui/features/openfactory/openfactory-model";
import { currentText } from "@brewbot/ui/text";
import { createSignal } from "solid-js";

export interface ProjectCheck {
  busy: () => boolean;
  error: () => string | undefined;
  runs: () => readonly OpenFactoryRunView[];
  run: (onDone?: () => void) => Promise<OpenFactoryRunView | null>;
}

const checks = new Map<string, ProjectCheck>();

export function projectCheck(channelId: string): ProjectCheck {
  const known = checks.get(channelId);
  if (known) return known;
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal<string | undefined>();
  const [runs, setRuns] = createSignal<OpenFactoryRunView[]>([]);
  const check: ProjectCheck = {
    busy,
    error,
    runs,
    run: async (onDone) => {
      if (busy()) return null;
      const { t, errorMessage } = currentText();
      setBusy(true);
      setError(undefined);
      try {
        const run = await window.brewbot.projects.runCheck({ channelId });
        const view: OpenFactoryRunView = { ...run, report: decodeOpenFactoryReport(run.report) };
        setRuns((previous) => [view, ...previous.filter((entry) => entry.runId !== run.runId)]);
        onDone?.();
        return view;
      } catch (cause) {
        setError(errorMessage(cause, t("openfactory.run.failed")));
        return null;
      } finally {
        setBusy(false);
      }
    },
  };
  checks.set(channelId, check);
  return check;
}
