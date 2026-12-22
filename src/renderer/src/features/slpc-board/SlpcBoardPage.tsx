import { Show } from "solid-js";
import { useAgents } from "../agents/agents-context";
import { useChannels } from "../channels/channels-context";
import { serverCanAdminister } from "../servers/server-capabilities";
import { useServers } from "../servers/servers-context";
import { useSlpcTeam } from "../slpc-team/slpc-team-context";
import { useUsage } from "../usage/usage-context";
import { useWindowPage } from "../window/window-page-context";
import { SlpcBoardScreen } from "./SlpcBoardScreen";
import { desktopSlpcBoardHost } from "./slpc-board-port";
import { slpcBoardAvailable } from "./slpc-board-rail";

export function SlpcBoardPage(props: { serverId: string }) {
  const { servers } = useServers();
  const { agentList } = useAgents();
  const usage = useUsage();
  const team = useSlpcTeam();
  const channels = useChannels();
  const windowPage = useWindowPage();
  const allowed = () => {
    const server = servers().find((item) => item.id === props.serverId);
    return slpcBoardAvailable(server?.kind === "local", serverCanAdminister(server), usage.slpcBoardEnabled());
  };
  const initialFilter = usage.takeSlpcBoardFilter();
  const groups = () => channels.state.channels.map((channel) => ({ id: channel.id, name: channel.name }));
  const openGroup = (channelId: string) => {
    windowPage.showAgents();
    void channels.open(channelId);
  };
  return (
    <Show when={allowed() ? props.serverId : null} keyed>
      {(serverId) => (
        <SlpcBoardScreen
          host={desktopSlpcBoardHost(serverId)}
          agents={agentList()}
          groups={groups()}
          onOpenGroup={openGroup}
          onOpenTask={openGroup}
          initialFilter={initialFilter}
          onCreateTeam={team.open}
        />
      )}
    </Show>
  );
}
