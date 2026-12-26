import { onCleanup, onSettled } from "solid-js";

export function createPoll(intervalMs: number, read: () => Promise<void>): () => Promise<void> {
  let timer: number | undefined;
  let stopped = false;
  let round = 0;
  const run = async () => {
    window.clearTimeout(timer);
    round += 1;
    const current = round;
    if (!document.hidden) await read();
    if (!stopped && current === round) timer = window.setTimeout(() => void run(), intervalMs);
  };
  const resume = () => {
    if (!document.hidden) void run();
  };
  onSettled(() => {
    document.addEventListener("visibilitychange", resume);
    void run();
  });
  onCleanup(() => {
    stopped = true;
    window.clearTimeout(timer);
    document.removeEventListener("visibilitychange", resume);
  });
  return run;
}
