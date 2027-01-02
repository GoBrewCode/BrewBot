import type { ChannelDraft } from "@brewbot/contracts/ipc";
import { currentText } from "@brewbot/ui/text";
import { Show } from "solid-js";
import { useNavigation } from "../../providers/navigation";
import { createAgentActivity } from "../agents/agent-activity";
import { useAgents } from "../agents/agents-context";
import { useChannels } from "../channels/channels-context";
import { channelDraftOf } from "../channels/channels-draft";
import { desktopPluginsHost } from "../plugins/plugins-port";
import { useServers } from "../servers/servers-context";
import { useUsage } from "../usage/usage-context";
import { useWindowPage } from "../window/window-page-context";
import { desktopWorkflowHost } from "../workflows/workflows-port";
import { SlpcBoardScreen } from "./SlpcBoardScreen";
import { desktopSlpcBoardHost } from "./slpc-board-port";
import { slpcBoardAvailable } from "./slpc-board-rail";
import { completeSlpcTeam } from "./slpc-complete-team";
import { factoryBotStatuses } from "./slpc-factory-details";
import { openGroupTask } from "./slpc-open-task";

export function SlpcBoardPage(props: { serverId: string }) {
  const { servers } = useServers();
  const { agentList } = useAgents();
  const usage = useUsage();
  const { agentStates } = createAgentActivity();
  const botStatuses = () => factoryBotStatuses(agentStates());
  const channels = useChannels();
  const windowPage = useWindowPage();
  const { focusChannelMessage } = useNavigation();
  const allowed = () => {
    const server = servers().find((item) => item.id === props.serverId);
    return slpcBoardAvailable(server, usage.slpcBoardEnabled());
  };
  const groups = () =>
    channels.state.channels.map((channel) => ({
      id: channel.id,
      name: channel.name,
      title: channel.title,
      instructions: channel.instructions,
      ...(channel.archived ? {} : { memberIds: channel.members.map((member) => member.agentId) }),
    }));
  let saving: Promise<unknown> = Promise.resolve();
  const editChannel = (channelId: string, edit: (draft: ChannelDraft) => void): Promise<boolean> => {
    const next = saving.then(() => {
      const channel = channels.state.channels.find((item) => item.id === channelId);
      if (!channel) return false;
      const draft = channelDraftOf(channel);
      edit(draft);
      return channels.command({ type: "save", operationId: crypto.randomUUID(), channelId, draft, update: true });
    });
    saving = next.catch(() => undefined);
    return next;
  };
  const resumeTask = async (channelId: string, taskId: string): Promise<void> => {
    const done = await channels.command({
      type: "resume",
      operationId: crypto.randomUUID(),
      channelId,
      taskId,
      recipientAgentId: null,
    });
    if (!done) throw new Error(channels.state.error ?? currentText().t("channel.error.action"));
  };
  const scopeKey = () => {
    const view = usage.state.channelView;
    return allowed() ? [props.serverId, view?.channelId ?? "", view?.office ? "office" : ""].join("\n") : null;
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
  const screen = (key: string) => {
    const [serverId = "", channelId = "", office = ""] = key.split("\n");
    const initialFilter = usage.takeSlpcBoardFilter();
    return (
      <SlpcBoardScreen
        host={desktopSlpcBoardHost(serverId)}
        agents={agentList()}
        botStatuses={botStatuses}
        groups={groups()}
        channelId={channelId || null}
        office={office !== ""}
        workflowHost={desktopWorkflowHost(serverId, () => servers().find((server) => server.id === serverId))}
        onOpenWorkflow={(workflowId) => windowPage.openWorkflows(null, { serverId, workflowId })}
        onOpenGroup={openGroup}
        onOpenProject={(id) => windowPage.openSlpcBoard(null, undefined, { channelId: id })}
        onOpenTask={openTask}
        onEditChannel={editChannel}
        initialFilter={initialFilter}
        onNewChannel={channels.create}
        onNewDepartment={channels.createDepartment}
        onResumeTask={resumeTask}
        onMessageAgent={async (agentId, text) => {
          await window.brewbot.agent.sendMessage({ agentId, text, clientMessageId: crypto.randomUUID() }, serverId);
        }}
        onCompleteTeam={async (channelId) => {
          const host = desktopSlpcBoardHost(serverId);
          await completeSlpcTeam({
            channelId,
            channels: channels.state.channels,
            supervisorId: (await host.overview()).supervisorAgentId,
            roles: host.roles,
            setRole: (id, agentId, role) => host.setRole({ channelId: id, agentId, role }),
            save: (id, draft) =>
              channels.command({
                type: "save",
                operationId: crypto.randomUUID(),
                channelId: id,
                draft,
                update: true,
              }),
            createBot: desktopPluginsHost(serverId).createCompanyBot,
          });
        }}
        onCreateBot={(role) => desktopPluginsHost(serverId).createCompanyBot(role)}
      />
    );
  };
  return (
    <Show when={scopeKey()} keyed>
      {screen}
    </Show>
  );
}
