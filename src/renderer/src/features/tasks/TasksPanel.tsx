import { type AgentApproval, LOCAL_SERVER_ID } from "@brewbot/contracts/ipc";
import type { ProjectChatThread } from "@brewbot/ui/features/tasks/TasksPage";
import { currentText } from "@brewbot/ui/text";
import { appendVoiceTranscript } from "@brewbot/ui/voice-recording";
import { createEffect, createSignal, onCleanup, untrack } from "solid-js";
import { actionToast } from "../../app/action-toast";
import { appPort } from "../../app/app-port";
import { deviceSendShortcut } from "../../preferences/send-shortcut-preference";
import { useNavigation } from "../../providers/navigation";
import { usePlatform } from "../../providers/platform";
import { useTurns } from "../../providers/turns";
import { useAgentTasks } from "../agent-tasks/agent-tasks-context";
import { useAgentThreads } from "../agent-threads/agent-threads-context";
import { remoteAgentError } from "../agents/agent-error-text";
import { attentionKey } from "../agents/agent-runtime-snapshot";
import { useAgents } from "../agents/agents-context";
import { readReplyThreads } from "../channels/channel-work-threads";
import { useChannels } from "../channels/channels-context";
import { createAttachmentDownloads } from "../conversation/attachment-downloads";
import { EMPTY_DRAFT } from "../conversation/composer-draft";
import { composerDraftKey } from "../conversation/conversation-keys";
import type { ComposerDraft } from "../conversation/conversation-types";
import { useDesktopMediaApproval } from "../conversation/desktop-media-approval";
import { nearWalletApi, useNearPaymentApproval } from "../conversation/near-payment-approval";
import { createVoiceStore, VOICE_LEVEL_COUNT, type VoiceStoreDeps } from "../conversation/stores/voice-store";
import { voiceStopNoticeText } from "../conversation/voice-status";
import { createServerResponseStyle } from "../servers/server-personality";
import { useServers } from "../servers/servers-context";
import { useWindowPage } from "../window/window-page-context";
import { projectChatThreads } from "./project-chat-threads";
import { projectTasksSource } from "./project-threads";
import { TasksView, type TasksVoiceAdapter, type TasksVoiceControls } from "./TasksView";
import { desktopTasksSource } from "./tasks-port";

const VOICE_TARGET_AGENT_ID = "tasks";

interface TasksPanelProps {
  serverId: string;
  hostName: string;
  channelId?: string | undefined;
  onBack?: (() => void) | undefined;
}

export function TasksPanel(props: TasksPanelProps) {
  const { agentList } = useAgents();
  const channels = useChannels();
  const windowPage = useWindowPage();
  const source = untrack(() =>
    props.channelId ? projectTasksSource(desktopTasksSource(), props.channelId) : desktopTasksSource(),
  );
  const project = () => channels.state.channels.find((channel) => channel.id === props.channelId);
  const agents = () => {
    const members = project()?.members;
    return members ? agentList().filter((agent) => members.some(({ agentId }) => agentId === agent.id)) : agentList();
  };
  const [chatThreads, setChatThreads] = createSignal<ProjectChatThread[]>([]);
  createEffect(
    () => {
      const current = project();
      return current ? JSON.stringify([current.id, current.lastMessage, current.activeTasks, props.serverId]) : null;
    },
    (key) => {
      const channelId = untrack(() => props.channelId);
      if (key === null || channelId === undefined) return;
      let stale = false;
      const serverId = untrack(() => props.serverId);
      void Promise.all([
        window.brewbot.agent.readChannel({ channelId }, serverId),
        window.brewbot.slpcBoard.items({ filter: { channelId } }, serverId).catch(() => null),
      ]).then(
        ([page, items]) => {
          if (!stale) setChatThreads(projectChatThreads(page, items?.items ?? [], readReplyThreads()));
        },
        () => undefined,
      );
      return () => {
        stale = true;
      };
    },
  );
  const openChatThread = async (channelId: string, messageId: string) => {
    windowPage.showAgents();
    await channels.open(channelId);
    focusChannelMessage(channelId, messageId);
  };
  const { approvals, pendingPrompts, respondToApprovalRequest } = useTurns();
  const threads = useAgentTasks();
  const mediaApproval = useDesktopMediaApproval();
  const { servers } = useServers();
  const { card: nearPaymentCard } = useNearPaymentApproval(() =>
    nearWalletApi(
      servers().find((server) => server.id === props.serverId),
      undefined,
    ),
  );
  const tabs = useAgentThreads();
  const { selectAgent, focusChannelMessage } = useNavigation();
  const platform = usePlatform();
  const responseStyle = createServerResponseStyle(
    () => servers().find((server) => server.id === props.serverId),
    window.brewbot.hostAdmin,
  );

  const attachmentFiles = createAttachmentDownloads({
    serverId: () => props.serverId,
    calls: () => ({
      open: (input) => window.brewbot.agent.openAttachment(input, props.serverId),
      stop: (attachmentId) => window.brewbot.agent.stopAttachmentDownload(attachmentId, props.serverId),
      subscribe: window.brewbot.agent.onAttachmentDownload,
    }),
    target: () => undefined,
    onError: (error) => {
      const { t, errorMessage } = currentText();
      actionToast.error(errorMessage(error, t("attachment.error.open")));
    },
  });

  const respondApproval = (approval: AgentApproval, decision: "accept" | "decline") =>
    respondToApprovalRequest(approval.agentId, approval.requestId, decision, {
      onError: (error) => {
        const { t, errorMessage } = currentText();
        actionToast.error(errorMessage(error, t("app.errorStatus.approval")));
      },
    });

  return (
    <TasksView
      {...props}
      hostName={project()?.name ?? props.hostName}
      project={
        props.channelId === undefined
          ? undefined
          : {
              name: project()?.name ?? props.hostName,
              chatThreads: chatThreads(),
              onOpenChatThread: ({ messageId }) => void openChatThread(props.channelId ?? "", messageId),
            }
      }
      source={source}
      failureText={props.serverId === LOCAL_SERVER_ID ? undefined : remoteAgentError}
      agents={agents()}
      mediaApproval={mediaApproval}
      voice={createTasksVoice}
      onOpenLink={(url) => void appPort().openUrl(url)}
      onAttachmentAction={attachmentFiles.open}
      downloads={attachmentFiles.downloads}
      files={{
        accepted: threads.filesAccepted,
        import: (data, serverId) => window.brewbot.agent.importAttachmentData(data, serverId),
        discard: (id, serverId) => window.brewbot.agent.discardDraftAttachment(id, serverId),
      }}
      approvals={approvals()}
      waitsForAnswer={(task) => pendingPrompts()[attentionKey(task.agentId, task.threadId)] !== undefined}
      onOpenInChat={(task) => {
        tabs.open(task.agentId, task.id);
        selectAgent(task.agentId);
      }}
      sendShortcut={deviceSendShortcut(platform.appInfo()?.platform)}
      responseStyle={responseStyle()}
      taskReadHandler={threads.taskReadHandler}
      onRespondApproval={respondApproval}
      approvalCard={(approval) =>
        nearPaymentCard(
          approval,
          () => respondApproval(approval, "accept"),
          () => respondApproval(approval, "decline"),
        )
      }
    />
  );
}

function createTasksVoice(controls: TasksVoiceControls): TasksVoiceAdapter {
  const [phase, setPhase] = createSignal<ReturnType<VoiceStoreDeps["voicePhase"]>>("idle");
  const [taskId, setTaskId] = createSignal<string | undefined>();
  const [levels, setLevels] = createSignal<number[]>(Array.from({ length: VOICE_LEVEL_COUNT }, () => 0));
  const [elapsedSeconds, setElapsedSeconds] = createSignal(0);
  const [liveText, setLiveText] = createSignal("");
  const [modelProgress, setModelProgress] = createSignal<number | null>(null);
  let mounted = true;
  const target = () => ({ agentId: VOICE_TARGET_AGENT_ID, serverId: controls.serverId() });
  const key = () => composerDraftKey(target());
  const draft = (): ComposerDraft => ({ ...EMPTY_DRAFT, text: controls.draft() });
  const resources: VoiceStoreDeps["resources"] = {
    voiceSubmitRequest: undefined,
    voiceDisposed: false,
    voiceRequestGeneration: 0,
    voiceRecorder: undefined,
    voiceStream: undefined,
    voiceRecordingTimer: undefined,
    voiceElapsedTimer: undefined,
    voiceChunks: [],
    voiceLiveRequest: undefined,
    voiceCloudStream: undefined,
    voiceMeterStop: undefined,
    voiceAgentId: undefined,
    voiceServerId: undefined,
    voiceThreadSend: false,
  };
  const showError = (message: string | null) => {
    if (message) controls.showError(message);
  };
  const store = createVoiceStore({
    props: {
      agent: { id: VOICE_TARGET_AGENT_ID },
      get server() {
        return { id: controls.serverId() };
      },
    },
    resources,
    voicePhase: phase,
    setVoicePhase: setPhase,
    setVoiceModelProgress: setModelProgress,
    voiceElapsedSeconds: elapsedSeconds,
    setVoiceElapsedSeconds: setElapsedSeconds,
    setVoiceLiveTranscript: (transcript) => setLiveText(transcript?.text ?? ""),
    voiceThreadKey: taskId,
    setVoiceThreadKey: setTaskId,
    setVoiceLevels: setLevels,
    drafts: () => ({ [key()]: draft() }),
    setDrafts: (update) => controls.setDraft(update({ [key()]: draft() })[key()]?.text ?? ""),
    setConversationErrors: (update) => showError(update({})[key()] ?? null),
    setComposerError: showError,
    setComposerFocusRequest: () => controls.focus(),
    clearConversationError: () => controls.clearError(),
    replaceConversationError: (_target, shown, next) => controls.replaceError(shown, next),
    setConversationError: (_target, message) => showError(message),
    viewIsMounted: () => mounted,
    hooks: {
      saveEdit: async () => false,
      submit: async (override) => controls.start(override?.text ?? controls.draft()),
      restoreTranscript: (_target, transcript) =>
        controls.setDraft(appendVoiceTranscript(controls.draft(), transcript)),
    },
    thread: {
      openDraftKey: () => (taskId() === undefined ? undefined : (controls.openTaskId() ?? undefined)),
      appendTranscript: controls.appendTaskTranscript,
      send: controls.sendTask,
      reportError: (message) => actionToast.error(message),
      reportStop: (notice) => actionToast.warning(voiceStopNoticeText(notice)),
    },
  });
  createEffect(
    () => ({ open: controls.openTaskId(), owner: taskId(), recording: phase() === "recording" }),
    ({ open, owner, recording }) => {
      if (recording && owner !== undefined && owner !== open) store.stopVoiceRecording();
    },
  );

  onCleanup(() => {
    mounted = false;
    resources.voiceDisposed = true;
    if (resources.voiceRecordingTimer) clearTimeout(resources.voiceRecordingTimer);
    if (resources.voiceElapsedTimer) clearInterval(resources.voiceElapsedTimer);
    if (resources.voiceRecorder?.state === "recording") resources.voiceRecorder.stop();
    for (const track of resources.voiceStream?.getTracks() ?? []) track.stop();
    resources.voiceMeterStop?.();
    store.cancelCloudStream();
  });

  return {
    get phase() {
      return phase();
    },
    get levels() {
      return levels();
    },
    get elapsedSeconds() {
      return elapsedSeconds();
    },
    get liveText() {
      return liveText();
    },
    get modelProgress() {
      return modelProgress();
    },
    get taskId() {
      return taskId();
    },
    onStart: () => void store.startVoiceRecording(),
    startTask: (id) => void store.startVoiceRecording(id),
    sendTask: store.stopVoiceRecordingAndSend,
    onCancel: store.cancelVoiceRecording,
    onFinish: store.stopVoiceRecording,
    submit() {
      if (phase() !== "recording") return;
      resources.voiceSubmitRequest = { ...target(), draft: draft(), queuedEdit: undefined };
      store.stopVoiceRecording();
    },
  };
}
