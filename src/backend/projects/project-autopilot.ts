import { type SlpcBoardSettings, slpcAutopilotActive } from "@brewbot/contracts/ipc";

const RETRY_MINUTES = [1, 10, 30] as const;
const CHECK_MS = 30_000;

export interface ProjectAutopilotDeps<Run> {
  settings(): SlpcBoardSettings;
  save(settings: SlpcBoardSettings): Promise<unknown>;
  scheduler: {
    stalledRuns(channelId: string): Run[];
    resume(run: Run, reason: string): Promise<void>;
    tick(channelId: string): Promise<void>;
  };
  report(error: unknown): void;
  now?: () => number;
}

export function autopilotMayStart(settings: SlpcBoardSettings, channelId: string, now: number): boolean {
  return settings.autopilotUntil?.[channelId] === undefined || slpcAutopilotActive(settings, channelId, now);
}

export function createProjectAutopilot<Run extends { runId: string }>(deps: ProjectAutopilotDeps<Run>) {
  const now = deps.now ?? Date.now;
  const retries = new Map<string, { count: number; at: number }>();
  let checking = false;

  async function end(channelIds: readonly string[]): Promise<void> {
    const settings = deps.settings();
    const left = Object.entries(settings.autopilotUntil ?? {}).filter(([id]) => !channelIds.includes(id));
    await deps.save({ ...settings, autopilotUntil: Object.fromEntries(left) });
    for (const channelId of channelIds) await deps.scheduler.tick(channelId);
  }

  async function retry(channelId: string): Promise<void> {
    for (const run of deps.scheduler.stalledRuns(channelId)) {
      const entry = retries.get(run.runId) ?? { count: 0, at: now() + RETRY_MINUTES[0] * 60_000 };
      retries.set(run.runId, entry);
      if (entry.count >= RETRY_MINUTES.length || now() < entry.at) continue;
      entry.count += 1;
      entry.at = now() + (RETRY_MINUTES[entry.count] ?? 0) * 60_000;
      await deps.scheduler.resume(run, "").catch(deps.report);
    }
  }

  async function check(): Promise<void> {
    if (checking) return;
    checking = true;
    try {
      const settings = deps.settings();
      const channels = Object.keys(settings.autopilotUntil ?? {});
      if (channels.length === 0) retries.clear();
      const expired = channels.filter((id) => !slpcAutopilotActive(settings, id, now()));
      if (expired.length > 0) await end(expired);
      if (!settings.enabled) return;
      for (const channelId of channels) if (!expired.includes(channelId)) await retry(channelId);
    } catch (error) {
      deps.report(error);
    } finally {
      checking = false;
    }
  }

  return {
    check,
    start(): () => void {
      void check();
      const timer = setInterval(() => void check(), CHECK_MS);
      timer.unref();
      return () => clearInterval(timer);
    },
  };
}
