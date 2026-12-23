const MAX_OLDER_PAGES = 20;

export interface SlpcTaskPage {
  channel: { id: string };
  tasks: readonly { id: string; requestMessageId: string }[];
  messages: readonly { id: string }[];
  olderCursor: number | null;
}

export interface SlpcTaskNavigation {
  showAgents: () => void;
  open: (channelId: string) => Promise<void>;
  page: () => SlpcTaskPage | null;
  loadOlder: () => Promise<void>;
  focusMessage: (channelId: string, messageId: string) => void;
}

export async function openGroupTask(nav: SlpcTaskNavigation, channelId: string, rootTaskId: string): Promise<void> {
  nav.showAgents();
  await nav.open(channelId);
  for (let step = 0; step <= MAX_OLDER_PAGES; step += 1) {
    const page = nav.page();
    if (page?.channel.id !== channelId) return;
    const messageId = page.tasks.find((task) => task.id === rootTaskId)?.requestMessageId;
    if (messageId && page.messages.some((entry) => entry.id === messageId)) {
      nav.focusMessage(channelId, messageId);
      return;
    }
    if (page.olderCursor === null) return;
    const cursor = page.olderCursor;
    await nav.loadOlder();
    if (nav.page()?.olderCursor === cursor) return;
  }
}
