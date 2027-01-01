import { type OpenFactoryRunView, OpenFactoryView } from "@brewbot/ui/features/openfactory/OpenFactoryView";
import type { OpenFactoryFinding } from "@brewbot/ui/features/openfactory/openfactory-model";
import { useText } from "@brewbot/ui/text";
import { createMemo, createSignal, Show } from "solid-js";
import { FactoryPage } from "../factory/FactoryPage";
import { projectCheck } from "../factory/project-check";
import { useServers } from "../servers/servers-context";
import { desktopSlpcBoardHost } from "../slpc-board/slpc-board-port";
import { openFactoryAvailable } from "./openfactory-access";
import { desktopOpenFactoryHost, type OpenFactoryHost } from "./openfactory-port";
import { createOpenFactoryRuns, type OpenFactoryRuns } from "./openfactory-runs";

const pageHosts = new Map<string, OpenFactoryHost>();

function pageHost(): OpenFactoryHost {
  const known = pageHosts.get("local");
  if (known) return known;
  const created = desktopOpenFactoryHost();
  pageHosts.set("local", created);
  return created;
}

interface CheckScreenProps {
  serverId: string;
  runs: OpenFactoryRuns;
  channelId: string;
  folder: string;
  onChecked: () => void;
}

function OpenFactoryScreen(props: CheckScreenProps) {
  const { format, t, errorMessage } = useText();
  const check = createMemo(() => projectCheck(props.channelId));
  const [taskError, setTaskError] = createSignal<string | undefined>();
  const runLabel = (ranAt: string) => {
    const date = new Date(ranAt);
    return Number.isNaN(date.getTime()) ? ranAt : format.date(date, { hour: "numeric", minute: "2-digit" });
  };
  const runs = createMemo<OpenFactoryRunView[]>(() => {
    const fresh = check()
      .runs()
      .filter((run) => run.folder === props.folder);
    const known = new Set(fresh.map((run) => run.runId));
    return [...fresh, ...props.runs.runs().filter((run) => run.folder === props.folder && !known.has(run.runId))];
  });
  const selected = () => runs().find((run) => run.runId === props.runs.selectedId()) ?? runs()[0] ?? null;

  async function createTask(finding: OpenFactoryFinding) {
    const where = finding.file ? ` (${finding.file}${finding.line ? `:${finding.line}` : ""})` : "";
    try {
      await desktopSlpcBoardHost(props.serverId).apply({
        kind: "intake",
        workType: "Task",
        summary: `${finding.message}${where}`,
        lane: "normal",
        createItem: true,
        channelId: props.channelId,
      });
      setTaskError(undefined);
    } catch (cause) {
      setTaskError(errorMessage(cause, t("openfactory.run.failed")));
    }
  }

  return (
    <OpenFactoryView
      runs={runs()}
      selected={selected()}
      busy={check().busy()}
      error={check().error() ?? taskError()}
      canRun
      runAgain
      embedded
      onRun={() => void check().run(props.onChecked)}
      onSelectRun={props.runs.select}
      onCreateTask={(finding) => void createTask(finding)}
      runLabel={runLabel}
    />
  );
}

export function OpenFactoryPage() {
  const { servers } = useServers();
  const activeServer = createMemo(() => servers().find((server) => server.active));
  const allowed = () => openFactoryAvailable(activeServer());
  const host = () => (allowed() ? pageHost() : undefined);
  const runs = createOpenFactoryRuns(host);
  return (
    <Show when={allowed()}>
      <FactoryPage
        serverId={activeServer()?.id ?? "local"}
        criteriaReport={(channelId, rootPath, onChecked) => (
          <OpenFactoryScreen
            serverId={activeServer()?.id ?? "local"}
            runs={runs}
            channelId={channelId}
            folder={rootPath}
            onChecked={onChecked}
          />
        )}
      />
    </Show>
  );
}
