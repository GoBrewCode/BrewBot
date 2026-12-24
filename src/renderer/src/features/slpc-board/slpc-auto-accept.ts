import type { SlpcBoardSettings } from "@brewbot/contracts/ipc";
import type { SlpcAutoAcceptProps } from "@brewbot/ui/features/slpc-board/SlpcAutoAccept";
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
  const change = async (on: boolean): Promise<void> => {
    const channel = channelId();
    if (channel === null || busy()) return;
    setBusy(true);
    setError(undefined);
    try {
      const current = await host.settings();
      const others = (current.autoAcceptChannels ?? []).filter((id) => id !== channel);
      await host.setSettings({ ...current, autoAcceptChannels: on ? [...others, channel] : others });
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
  return (): SlpcAutoAcceptProps | undefined => {
    const current = settings();
    const channel = channelId();
    if (current === undefined || channel === null) return undefined;
    return {
      on: current.autoAcceptChannels?.includes(channel) === true,
      busy: busy(),
      error: error(),
      onChange: (on) => void change(on),
    };
  };
}
