import { Show } from "solid-js";
import { useNavigation } from "../../navigation";
import { useAgents } from "../agents/agents-context";
import { useChannels } from "../channels/channels-context";
import { channelDraftOf, toggleChannelMember } from "../channels/channels-draft";
import { serverCanAdminister } from "../servers/server-capabilities";
import { useServers } from "../servers/servers-context";
import { useUsage } from "../usage/usage-context";
import { useWindowPage } from "../window/window-page-context";
import { SlpcBoardScreen } from "./SlpcBoardScreen";
import { desktopSlpcBoardHost } from "./slpc-board-port";
import { slpcBoardAvailable } from "./slpc-board-rail";
import { openGroupTask } from "./slpc-open-task";

export function SlpcBoardPage(props: { serverId: string }) {
  const { servers } = useServers();
  const { agentList } = useAgents();
  const usage = useUsage();
  const channels = useChannels();
  const windowPage = useWindowPage();
  const { focusChannelMessage } = useNavigation();
  const allowed = () => {
    const server = servers().find((item) => item.id === props.serverId);
    return slpcBoardAvailable(server?.kind === "local", serverCanAdminister(server), usage.slpcBoardEnabled());
  };
  const initialFilter = usage.takeSlpcBoardFilter();
  const groups = () =>
    channels.state.channels.map((channel) => ({
      id: channel.id,
      name: channel.name,
      ...(channel.archived ? {} : { memberIds: channel.members.map((member) => member.agentId) }),
    }));
  const joinChannel = async (channelId: string, agentId: string) => {
    const channel = channels.state.channels.find((item) => item.id === channelId);
    if (!channel) return false;
    const draft = channelDraftOf(channel);
    toggleChannelMember(draft, agentId, true);
    return channels.command({ type: "save", operationId: crypto.randomUUID(), channelId, draft, update: true });
  };
  const openGroup = (channelId: string) => {
    windowPage.showAgents();
    void channels.open(channelId);
  };
  const openTask = (channelId: string, rootTaskId: string) =>
    void openGroupTask(
      {
        showAgents: windowPage.showAgents,
        open: channels.open,
        page: () => channels.state.page,
        loadOlder: channels.loadOlder,
        focusMessage: focusChannelMessage,
      },
      channelId,
      rootTaskId,
    );
  return (
    <Show when={allowed() ? props.serverId : null} keyed>
      {(serverId) => (
        <SlpcBoardScreen
          host={desktopSlpcBoardHost(serverId)}
          agents={agentList()}
          groups={groups()}
          onOpenGroup={openGroup}
          onOpenTask={openTask}
          onJoinChannel={joinChannel}
          initialFilter={initialFilter}
          onNewChannel={channels.create}
        />
      )}
    </Show>
  );
}
