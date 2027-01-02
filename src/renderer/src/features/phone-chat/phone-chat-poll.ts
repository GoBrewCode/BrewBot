import { onCleanup, onSettled } from "solid-js";

export type PollRound = () => boolean;

export function createPoll(intervalMs: number, read: (current: PollRound) => Promise<void>): () => Promise<void> {
  let timer: number | undefined;
  let stopped = false;
  let round = 0;
  const run = async () => {
    window.clearTimeout(timer);
    const started = round + 1;
    round = started;
    if (!document.hidden) await read(() => round === started);
    if (!stopped && round === started) timer = window.setTimeout(() => void run(), intervalMs);
  };
  const wake = () => {
    if (!document.hidden) void run();
  };
  const reconnected = () => {
    if (navigator.onLine && !document.hidden) void run();
  };
  onSettled(() => {
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("pageshow", wake);
    window.addEventListener("online", reconnected);
    void run();
  });
  onCleanup(() => {
    stopped = true;
    window.clearTimeout(timer);
    document.removeEventListener("visibilitychange", wake);
    window.removeEventListener("pageshow", wake);
    window.removeEventListener("online", reconnected);
  });
  return run;
}
