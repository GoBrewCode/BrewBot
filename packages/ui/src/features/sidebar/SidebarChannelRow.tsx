import { coordinatorText } from "@brewbot/contracts/coordinator-text";
import type { ChannelSummary } from "@brewbot/contracts/ipc";
import { Badge, Button, buttonVariants, ChevronDown, ContextMenu } from "@brewbot/ui";
import type { JSX } from "@solidjs/web";
import { createEffect, createMemo, createSignal, For, Show } from "solid-js";
import { useText } from "../../text";
import { ChannelAvatar } from "../channels/ChannelAvatar";
import { SidebarAgentIndicator, SidebarWaitChip, SidebarWaitTooltip } from "./SidebarAgentIndicator";
import { SidebarChannelContextMenu, SidebarDeletedChannelContextMenu } from "./SidebarChannelContextMenu";
import { SidebarFolderPinMark } from "./SidebarFolderPinItem";
import { SidebarNameTooltip } from "./SidebarNameTooltip";
import { sidebarUnreadBadge } from "./sidebar-agent-states";
import { sidebarAgentStateLabel, sidebarMessageTime } from "./sidebar-filtering";
import { useSidebarScope } from "./sidebar-scope";
import { SIDEBAR_CHANNEL_VIEW_LABEL, type SidebarProps } from "./sidebar-types";

export const channelViewsOpenId = (channelId: string) => `channel:${channelId}:open`;

export function channelViewsShown(
  props: Pick<SidebarProps, "channelViews" | "compact" | "collapsedSectionIds">,
  channelId: string,
): boolean {
  return (
    props.channelViews !== undefined &&
    !props.compact &&
    props.collapsedSectionIds.includes(channelViewsOpenId(channelId))
  );
}

export function SidebarChannelViewList(viewProps: { channelId: string }) {
  const { props } = useSidebarScope();
  const { t } = useText();
  return (
    <Show when={channelViewsShown(props, viewProps.channelId) ? props.channelViews : undefined}>
      {(views) => (
        <ul class="sidebar-channel-views">
          <For each={views().views}>
            {(view) => {
              const current = () => views().active?.channelId === viewProps.channelId && views().active?.view === view;
              return (
                <li>
                  <Button
                    variant="ghost"
                    class="sidebar-thread-row sidebar-channel-view"
                    aria-current={current() ? "page" : undefined}
                    onClick={() => views().onOpen(viewProps.channelId, view)}
                  >
                    <span class="sidebar-thread-title">{t(SIDEBAR_CHANNEL_VIEW_LABEL[view])}</span>
                  </Button>
                </li>
              );
            }}
          </For>
        </ul>
      )}
    </Show>
  );
}

export function SidebarChannelRow(rowProps: { channel: ChannelSummary; waiting?: boolean }) {
  const {
    dragOffset,
    draggedChatId,
    endChatDragging,
    chatIsFolderPinned,
    chatsDraggable,
    props,
    sidebarClickIsSuppressed,
    startChatDragging,
  } = useSidebarScope();
  const { t, format, sourceText } = useText();
  const active = () => props.activeChannelId === rowProps.channel.id;
  const viewsEnabled = () =>
    props.channelViews !== undefined && !props.compact && !rowProps.waiting && !rowProps.channel.archived;
  const viewsOpenId = () => channelViewsOpenId(rowProps.channel.id);
  const viewsOpen = () => viewsEnabled() && props.collapsedSectionIds.includes(viewsOpenId());
  const highlighted = () => active() && !viewsOpen();
  createEffect(
    () => props.channelViews?.active?.channelId === rowProps.channel.id,
    (current, previous) => {
      if (current && !previous && viewsEnabled() && !viewsOpen()) props.onToggleSection(viewsOpenId());
    },
  );
  const channelWait = () => props.channelWaits?.[rowProps.channel.id];
  const badgeState = createMemo(() => sidebarUnreadBadge(rowProps.channel.unreadCount, channelWait()));
  const wait = () => (rowProps.waiting ? channelWait() : undefined);
  const stateLabel = () => {
    const current = channelWait();
    return current ? sidebarAgentStateLabel(current, t, format, sourceText) : "";
  };
  const waitLabel = () => (stateLabel() ? `. ${stateLabel()}` : "");
  const folderPin = () => ({ kind: "channel" as const, id: rowProps.channel.id });
  const folderPinLabel = () =>
    !rowProps.waiting && !rowProps.channel.archived && chatIsFolderPinned(folderPin())
      ? `. ${t("sidebar.pinnedInFolder")}`
      : "";
  const draggable = () => !rowProps.channel.archived && chatsDraggable() && !props.compact && !rowProps.waiting;
  const [menuOpen, setMenuOpen] = createSignal(false);
  const title = () => {
    const label = rowProps.channel.title.trim();
    return label === rowProps.channel.name.trim() ? "" : label;
  };
  const previewPending = () => props.channelPreviewsPending === true && !rowProps.channel.lastMessage;
  const time = () =>
    previewPending() ? "" : sidebarMessageTime(rowProps.channel.lastMessage?.at ?? rowProps.channel.createdAt, format);
  const lastMessageText = () => {
    const message = rowProps.channel.lastMessage;
    if (!message) return undefined;
    return coordinatorText(message.author, message.text, sourceText);
  };
  const preview = () => {
    const waitDetail = wait()?.detail;
    const text =
      (waitDetail && sourceText(waitDetail)) ||
      (lastMessageText() ?? (previewPending() ? "" : t("sidebar.channel.noMessages")));
    return rowProps.channel.activeTasks > 0 ? t("sidebar.channel.workingPreview", { preview: text }) : text;
  };
  const labelPreview = () => (wait()?.detail && rowProps.channel.activeTasks === 0 ? "" : `. ${preview()}`);
  const row = (): JSX.Element => (
    <ContextMenu.Root modal={false} onOpenChange={setMenuOpen}>
      <ContextMenu.Trigger
        as="button"
        type="button"
        class={[
          buttonVariants({ variant: "ghost" }),
          "agent-row channel-row",
          {
            "agent-row-active": highlighted(),
            "sidebar-agent-row-dragging": draggedChatId() === rowProps.channel.id,
          },
        ]}
        aria-label={`${rowProps.channel.name}${title() ? `, ${title()}` : ""}${folderPinLabel()}${labelPreview()}${waitLabel()}`}
        aria-pressed={highlighted() ? "true" : "false"}
        data-cuelume-navigate=""
        onClick={(event: MouseEvent) => {
          if (!sidebarClickIsSuppressed(event)) props.onSelectChannel?.(rowProps.channel.id);
        }}
      >
        <span class="agent-row-avatar">
          <ChannelAvatar
            members={rowProps.channel.members}
            agents={props.agents}
            layout="cluster"
            icon={rowProps.channel.icon}
            imageUrl={rowProps.channel.imageUrl}
          />
          <SidebarAgentIndicator state={badgeState} />
        </span>
        <span class="agent-row-copy">
          <span class="agent-row-heading">
            <span class="agent-row-title">
              <span class="agent-row-name">
                <strong dir="auto">{rowProps.channel.name}</strong>
                <Show when={!rowProps.waiting && !rowProps.channel.archived}>
                  <SidebarFolderPinMark item={folderPin()} />
                </Show>
              </span>
              <Show when={title()}>
                {(label) => (
                  <Badge class="agent-role-badge" title={label()}>
                    <span dir="auto">{label()}</span>
                  </Badge>
                )}
              </Show>
            </span>
            <Show when={wait()} fallback={<span class="agent-row-time">{time()}</span>}>
              {(current) => <SidebarWaitChip reason={current().reason} />}
            </Show>
          </span>
          <span class="agent-row-preview" dir="auto">
            {preview()}
          </span>
        </span>
        <Show when={rowProps.channel.unreadCount > 0}>
          <span class="sr-only">{t("sidebar.channel.unread", { count: rowProps.channel.unreadCount })}</span>
        </Show>
      </ContextMenu.Trigger>
      <Show
        when={!rowProps.channel.archived}
        fallback={
          <Show when={props.onRestoreChannel}>
            <SidebarDeletedChannelContextMenu channel={rowProps.channel} />
          </Show>
        }
      >
        <SidebarChannelContextMenu channel={rowProps.channel} pinned={false} />
      </Show>
    </ContextMenu.Root>
  );
  return (
    <>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: Native drag belongs to the wrapper around the accessible button. */}
      <div
        class={[
          "sidebar-agent-item",
          {
            "sidebar-agent-item-dragging": draggedChatId() === rowProps.channel.id,
            "sidebar-drag-shifting": dragOffset(rowProps.channel.id).y !== 0,
          },
        ]}
        style={`--sidebar-drag-y: ${dragOffset(rowProps.channel.id).y}px;`}
        data-chat-id={rowProps.waiting ? undefined : rowProps.channel.id}
        draggable={draggable() ? "true" : "false"}
        onDragStart={(event: DragEvent & { currentTarget: HTMLElement }) =>
          startChatDragging(event, rowProps.channel.id)
        }
        onDragEnd={endChatDragging}
      >
        <Show
          when={wait()}
          fallback={
            <SidebarNameTooltip
              name={rowProps.channel.name}
              title={title()}
              preview={preview()}
              detail={stateLabel()}
              menuOpen={menuOpen()}
            >
              {row()}
            </SidebarNameTooltip>
          }
        >
          {(current) => (
            <SidebarWaitTooltip
              wait={current()}
              menuOpen={menuOpen()}
              name={props.compact ? rowProps.channel.name : undefined}
            >
              {row()}
            </SidebarWaitTooltip>
          )}
        </Show>
        <Show when={viewsEnabled()}>
          <Button
            variant="ghost"
            class="sidebar-threads-toggle"
            data-open={viewsOpen() ? "" : undefined}
            aria-expanded={viewsOpen() ? "true" : "false"}
            aria-label={t("sidebar.channel.views", { name: rowProps.channel.name })}
            title={viewsOpen() ? t("sidebar.channel.viewsHide") : t("sidebar.channel.viewsShow")}
            onClick={() => props.onToggleSection(viewsOpenId())}
          >
            <ChevronDown class="sidebar-threads-toggle-icon" aria-hidden="true" />
          </Button>
        </Show>
      </div>
      <Show when={viewsEnabled()}>
        <SidebarChannelViewList channelId={rowProps.channel.id} />
      </Show>
    </>
  );
}
