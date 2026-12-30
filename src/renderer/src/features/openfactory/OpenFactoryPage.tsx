import { OpenFactoryView } from "@brewbot/ui/features/openfactory/OpenFactoryView";
import { useText } from "@brewbot/ui/text";
import { createMemo, Show } from "solid-js";
import { useServers } from "../servers/servers-context";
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

function OpenFactoryScreen(props: { runs: OpenFactoryRuns }) {
  const { format } = useText();
  const runLabel = (ranAt: string) => {
    const date = new Date(ranAt);
    return Number.isNaN(date.getTime()) ? ranAt : format.date(date, { hour: "numeric", minute: "2-digit" });
  };
  return (
    <OpenFactoryView
      runs={props.runs.runs()}
      selected={props.runs.selected()}
      busy={props.runs.busy()}
      error={props.runs.error() ?? undefined}
      canRun
      onRun={() => void props.runs.run()}
      onSelectRun={props.runs.select}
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
      <OpenFactoryScreen runs={runs} />
    </Show>
  );
}
