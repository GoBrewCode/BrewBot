import type { ProjectOverview, ProjectSummary } from "@brewbot/contracts/ipc";
import { currentText } from "@brewbot/ui/text";
import { createSignal, onCleanup, onSettled } from "solid-js";
import type { FactoryHost } from "./factory-port";

export type FactoryLoadStatus = "loading" | "ready" | "error";

export type BoardChanged = (listener: () => void) => () => void;

export function createFactoryProjects(host: FactoryHost, boardChanged: BoardChanged) {
  const { errorMessage, t } = currentText();
  const [projects, setProjects] = createSignal<ProjectSummary[]>([]);
  const [status, setStatus] = createSignal<FactoryLoadStatus>("loading");
  const [error, setError] = createSignal<string | undefined>();
  const [overviews, setOverviews] = createSignal<ReadonlyMap<string, ProjectOverview>>(new Map());
  const [overviewError, setOverviewError] = createSignal<string | undefined>();
  let overviewRequest = 0;

  async function reload(): Promise<void> {
    if (status() !== "ready") setStatus("loading");
    setError(undefined);
    try {
      setProjects(await host.list());
      setStatus("ready");
    } catch (cause) {
      setError(errorMessage(cause, t("factoryProjects.list.error")));
      setStatus("error");
    }
  }

  async function refreshOverview(): Promise<void> {
    const request = ++overviewRequest;
    try {
      const rows = await host.overview();
      if (request !== overviewRequest) return;
      setOverviews(new Map(rows.map((row) => [row.channelId, row])));
      setOverviewError(undefined);
    } catch (cause) {
      if (request === overviewRequest) setOverviewError(errorMessage(cause, t("factoryProjects.list.error")));
    }
  }

  const overviewOf = (channelId: string) => overviews().get(channelId);

  onSettled(() => {
    void reload();
    void refreshOverview();
  });
  const onFocus = () => {
    void refreshOverview();
  };
  window.addEventListener("focus", onFocus);
  const stopBoard = boardChanged(() => void refreshOverview());
  onCleanup(() => {
    window.removeEventListener("focus", onFocus);
    stopBoard();
  });

  return { projects, status, error, overviewError, reload, overviewOf, refreshOverview };
}

export type FactoryProjects = ReturnType<typeof createFactoryProjects>;
