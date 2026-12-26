import type { ChannelPage, SlpcListItem } from "@brewbot/contracts/ipc";
import { markdownPreviewText } from "@brewbot/contracts/markdown-preview-text";
import type { ProjectChatThread } from "@brewbot/ui/features/tasks/TasksPage";
import { channelReplyThread, channelWorkThreads } from "../channels/channel-work-threads";

export function projectChatThreads(
  page: Pick<ChannelPage, "messages" | "tasks">,
  items: readonly SlpcListItem[],
  replyRootIds: readonly string[],
): ProjectChatThread[] {
  const { threads, itemOf } = channelWorkThreads(page.messages, page.tasks);
  const work = [...threads.values()].flatMap((thread): ProjectChatThread[] => {
    const item = items.find((entry) => entry.id === thread.itemId);
    const step = thread.steps.at(-1);
    if (!item || !step || item.state === "Closed" || item.state === "Removed") return [];
    return [
      {
        messageId: step.id,
        title: `#${item.id} ${item.title}`,
        agentId: step.agentId,
        working: step.state === "queued" || step.state === "running",
      },
    ];
  });
  const plain = page.messages.filter((entry) => itemOf(entry.id) === undefined);
  const replies = plain.flatMap((root): ProjectChatThread[] => {
    if (!replyRootIds.includes(root.id)) return [];
    const thread = channelReplyThread(plain, page.tasks, root.id);
    const last = thread.at(-1);
    if (!last || thread.length < 2) return [];
    const taskIds = new Set(thread.map((entry) => entry.taskId));
    return [
      {
        messageId: last.id,
        title: markdownPreviewText(root.message.text),
        agentId: thread.findLast((entry) => entry.author.kind === "agent")?.author.id ?? null,
        working: page.tasks.some(
          (task) => taskIds.has(task.id) && ["queued", "running", "waiting"].includes(task.state),
        ),
      },
    ];
  });
  return [...work, ...replies].reverse();
}
