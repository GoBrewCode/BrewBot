import { type SlpcBoardSettings, slpcAutopilotActive } from "@brewbot/contracts/ipc";
import { createSignal, onCleanup } from "solid-js";
import type { SlpcBoardHost } from "./slpc-board-port";

type SettingsHost = Pick<SlpcBoardHost, "settings" | "setSettings" | "onChanged">;

export function createSlpcAutoAccept(host: SettingsHost, channelId: () => string | null) {
  const [settings, setSettings] = createSignal<SlpcBoardSettings>();
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal<unknown>();
  let generation = 0;
  const read = async (): Promise<void> => {
    const request = ++generation;
    const next = await host.settings().catch(() => undefined);
    if (request === generation && next !== undefined) setSettings(next);
  };
  const change = async (patch: (current: SlpcBoardSettings, channel: string) => SlpcBoardSettings): Promise<void> => {
    const channel = channelId();
    if (channel === null || busy()) return;
    setBusy(true);
    setError(undefined);
    try {
      await host.setSettings(patch(await host.settings(), channel));
      await read();
    } catch (caught) {
      setError(caught);
    } finally {
      setBusy(false);
    }
  };
  void read();
  const stop = host.onChanged(() => void read());
  onCleanup(() => {
    generation += 1;
    stop();
  });
  return () => {
    const current = settings();
    const channel = channelId();
    if (current === undefined || channel === null) return undefined;
    return {
      on: current.autoAcceptChannels?.includes(channel) === true,
      busy: busy(),
      error: error(),
      onChange: (on: boolean) =>
        void change((saved, id) => {
          const others = (saved.autoAcceptChannels ?? []).filter((other) => other !== id);
          return { ...saved, autoAcceptChannels: on ? [...others, id] : others };
        }),
      autopilotUntil: slpcAutopilotActive(current, channel, Date.now()) ? current.autopilotUntil?.[channel] : undefined,
      onAutopilot: (hours: number | null) =>
        void change((saved, id) => {
          const until = Object.entries(saved.autopilotUntil ?? {}).filter(([other]) => other !== id);
          if (hours !== null) until.push([id, new Date(Date.now() + hours * 3_600_000).toISOString()]);
          return { ...saved, autopilotUntil: Object.fromEntries(until) };
        }),
    };
  };
}
