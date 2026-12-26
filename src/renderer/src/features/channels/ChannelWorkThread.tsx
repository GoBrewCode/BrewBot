import type { ChannelMessage, ChannelTask } from "@brewbot/contracts/ipc";
import { SettingsPanel, SettingsPanelContent, SettingsPanelHeader } from "@brewbot/ui/components/SettingsPanel";
import type { AgentMessage, AgentProfile } from "@brewbot/ui/data";
import { type WorkStep, WorkStepHeading, WorkThreadReply } from "@brewbot/ui/features/channels/WorkThread";
import { AgentStepsDisclosure } from "@brewbot/ui/features/conversation/AgentSteps";
import { ChatActionMarker } from "@brewbot/ui/features/conversation/ChatActionMarker";
import { type ChatMessageAuthor, ChatMessageRow } from "@brewbot/ui/features/conversation/ChatMessageRow";
import { useText } from "@brewbot/ui/text";
import { createEffect, createMemo, For, Show } from "solid-js";
import { createSidePanelWidth, readSidePanelWidth, saveSidePanelWidth } from "../../components/side-panel-width";
import { conversationRuntime } from "../conversation/conversation-runtime";
import { useConversationViewScope } from "../conversation/conversation-scope";
import type { ConversationChannelSettingsPaneProps } from "../conversation/conversation-types";
import { createTurnSteps, isTurnAnswer } from "../conversation/turn-steps";
import { channelConversationRows } from "./channel-conversation-rows";

export function ChannelWorkThreadPane(
  props: ConversationChannelSettingsPaneProps & {
    itemId: number | null;
    title: string | null;
    focus: { messageId: string } | null;
    entries: readonly ChannelMessage[];
    steps: readonly WorkStep[];
    tasks: readonly ChannelTask[];
    agents: AgentProfile[];
    author: (message: AgentMessage) => ChatMessageAuthor;
    onReply: ((text: string) => Promise<string | null>) | null;
  },
) {
  const { t, sourceText } = useText();
  const {
    props: view,
    openExternalMessageUrl,
    previewAttachment,
    attachmentAction,
    attachmentDownloads,
    openSharedFile,
    openWorkspaceFile,
  } = useConversationViewScope();
  const runtime = conversationRuntime(view);
  const [panelWidth, setPanelWidth] = createSidePanelWidth();
  createEffect(panelWidth, (width) => {
    props.onWidthChange(width);
  });
  const rows = createMemo(() => channelConversationRows(props.entries, props.tasks, sourceText));
  const shownRows = createMemo(() => {
    const answered = new Set(rows().flatMap((row) => (row.turnId && isTurnAnswer(row) ? [row.turnId] : [])));
    return rows().filter((row) => row.kind !== "thinking" || !row.turnId || !answered.has(row.turnId));
  });
  let stepsElement: HTMLElement | undefined;
  createEffect(
    () => props.focus,
    (focus) => {
      if (!focus) return;
      stepsElement
        ?.querySelector(`[data-work-message="${CSS.escape(focus.messageId)}"]`)
        ?.scrollIntoView({ block: "center" });
    },
  );
  const turnSteps = createTurnSteps({ messages: rows, lines: () => undefined, activeTurnId: () => null });
  const stepOf = (id: string) => props.steps.find((step) => step.id === id);
  const stepsAbove = (messageId: string) => (
    <Show when={turnSteps.stepsAbove(messageId)}>
      {(steps) => <AgentStepsDisclosure steps={steps()} defaultOpen={false} list={false} />}
    </Show>
  );
  const message = (row: () => AgentMessage) => (
    <Show
      when={row().kind !== "thinking"}
      fallback={<AgentStepsDisclosure steps={turnSteps.stepsOfTurn(row().turnId)} defaultOpen />}
    >
      <ChatMessageRow
        message={row()}
        author={props.author(row())}
        showAuthor
        showTime
        steps={stepsAbove(row().id)}
        agents={props.agents}
        onSelectAgent={view.onSelectAgent}
        onOpenLink={(url) => void openExternalMessageUrl(url)}
        onPreview={(attachment) => void previewAttachment(attachment)}
        onAttachmentAction={attachmentAction}
        onDownload={(attachment) => attachmentAction(attachment, "download")}
        onOpenSharedFile={(path) => openSharedFile(path)}
        onOpenWorkspaceFile={(path) => openWorkspaceFile(path, undefined, row().senderAgentId)}
        mediaSource={runtime.attachmentMedia}
        downloads={attachmentDownloads}
      />
    </Show>
  );
  return (
    <SettingsPanel
      onResizeEnd={saveSidePanelWidth}
      preferredWidth={readSidePanelWidth}
      id="channel-side-panel"
      label={t(props.itemId === null ? "chat.reference.kind.thread" : "channel.work.thread")}
      width={panelWidth()}
      maxWidth={props.maxWidth}
      onResize={setPanelWidth}
    >
      <SettingsPanelHeader
        title={props.itemId === null ? t("chat.reference.kind.thread") : `#${props.itemId}`}
        onClose={props.onClose}
        closeLabel={t("channel.work.close")}
      />
      <SettingsPanelContent>
        <Show when={props.title}>
          <p class="work-thread-name">{props.title}</p>
        </Show>
        <Show when={shownRows().length > 0} fallback={<p class="slpc-muted">{t("channel.work.empty")}</p>}>
          <div
            class="work-thread-steps"
            ref={(element) => {
              stepsElement = element;
            }}
          >
            <For each={shownRows()} keyed={(row) => row.id}>
              {(row) => (
                <div data-work-message={row().id}>
                  <Show
                    when={stepOf(row().id)}
                    fallback={
                      <Show when={row().actionMarker} fallback={message(row)}>
                        {(marker) => (
                          <ChatActionMarker
                            marker={marker()}
                            agents={props.agents}
                            onSelectAgent={view.onSelectAgent}
                          />
                        )}
                      </Show>
                    }
                  >
                    {(step) => <WorkStepHeading step={step()} agents={props.agents} />}
                  </Show>
                </div>
              )}
            </For>
          </div>
        </Show>
      </SettingsPanelContent>
      <Show when={props.onReply}>
        {(reply) => (
          <WorkThreadReply
            hint={props.itemId === null ? undefined : t("channel.work.reply.hint")}
            onSend={(text) => reply()(text)}
          />
        )}
      </Show>
    </SettingsPanel>
  );
}
