import type { SlpcQueueReason } from "@brewbot/contracts/ipc";
import { useText } from "@brewbot/ui/text";
import { For, Show } from "solid-js";

export interface SlpcQueueRow {
  itemId: number;
  title: string;
  position: number;
  reason: SlpcQueueReason;
}

export interface SlpcQueuePanelProps {
  running: number;
  limit: number | null;
  rows: readonly SlpcQueueRow[];
}

const REASON_KEY = {
  runningLimit: "slpcBoard.queue.reason.runningLimit",
} as const satisfies Record<SlpcQueueReason, string>;

/** The items that wait for a free place in one factory, in order, with the reason each one waits. */
export function SlpcQueuePanel(props: SlpcQueuePanelProps) {
  const { t } = useText();
  const ordered = () => [...props.rows].sort((a, b) => a.position - b.position);
  return (
    <Show when={props.rows.length > 0}>
      <section class="slpc-queue" aria-label={t("slpcBoard.queue.title", { count: props.rows.length })}>
        <h3 class="slpc-queue-title">{t("slpcBoard.queue.title", { count: props.rows.length })}</h3>
        <p class="slpc-queue-limit">
          {props.limit === null
            ? t("slpcBoard.queue.noLimit")
            : t("slpcBoard.queue.limit", { running: props.running, limit: props.limit })}
        </p>
        <ol class="slpc-queue-list">
          <For each={ordered()}>
            {(row) => (
              <li class="slpc-queue-row" data-queue-position={row.position}>
                <span class="slpc-queue-position">{row.position}</span>
                <span class="slpc-queue-item">
                  #{row.itemId} {row.title}
                </span>
                <span class="slpc-queue-reason">
                  {t(REASON_KEY[row.reason], { running: props.running, limit: props.limit ?? 0 })}
                </span>
              </li>
            )}
          </For>
        </ol>
      </section>
    </Show>
  );
}
