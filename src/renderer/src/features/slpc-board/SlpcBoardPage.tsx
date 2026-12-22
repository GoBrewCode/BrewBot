import { Show } from "solid-js";
import { useAgents } from "../agents/agents-context";
import { serverCanAdminister } from "../servers/server-capabilities";
import { useServers } from "../servers/servers-context";
import { useUsage } from "../usage/usage-context";
import { SlpcBoardScreen } from "./SlpcBoardScreen";
import { desktopSlpcBoardHost } from "./slpc-board-port";
import { slpcBoardAvailable } from "./slpc-board-rail";

export function SlpcBoardPage(props: { serverId: string }) {
  const { servers } = useServers();
  const { agentList } = useAgents();
  const usage = useUsage();
  const allowed = () => {
    const server = servers().find((item) => item.id === props.serverId);
    return slpcBoardAvailable(server?.kind === "local", serverCanAdminister(server), usage.slpcBoardEnabled());
  };
  const initialFilter = usage.takeSlpcBoardFilter();
  return (
    <Show when={allowed() ? props.serverId : null} keyed>
      {(serverId) => (
        <SlpcBoardScreen host={desktopSlpcBoardHost(serverId)} agents={agentList()} initialFilter={initialFilter} />
      )}
    </Show>
  );
}
