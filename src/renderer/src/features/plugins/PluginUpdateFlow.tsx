import type { PluginUpdatePreview } from "@brewbot/contracts/ipc";
import { type PluginUpdateChannel, PluginUpdateDialog } from "@brewbot/ui/features/plugins/PluginUpdateDialog";
import { createSignal, onCleanup } from "solid-js";
import type { PluginsHost } from "./plugins-port";

export interface PluginUpdateFlowProps {
  port: PluginsHost;
  pluginId: string;
  message: (caught: unknown) => string;
  onDone: () => void;
  onClose: () => void;
}

export function PluginUpdateFlow(props: PluginUpdateFlowProps) {
  const [preview, setPreview] = createSignal<PluginUpdatePreview | null>(null);
  const [channels, setChannels] = createSignal<PluginUpdateChannel[]>([]);
  const [pending, setPending] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);
  let disposed = false;
  onCleanup(() => {
    disposed = true;
  });
  void props.port.channelNames().then(
    (list) => {
      if (!disposed) setChannels(list);
    },
    () => undefined,
  );
  void props.port.updatePreview(props.pluginId).then(
    (next) => {
      if (!disposed) setPreview(next);
    },
    (caught) => {
      if (!disposed) setError(props.message(caught));
    },
  );

  async function confirm(): Promise<void> {
    const draftId = preview()?.draftId;
    if (!draftId) return;
    setPending(true);
    setError(null);
    try {
      await props.port.update(draftId);
      if (!disposed) props.onDone();
    } catch (caught) {
      if (!disposed) setError(props.message(caught));
    } finally {
      if (!disposed) setPending(false);
    }
  }

  return (
    <PluginUpdateDialog
      preview={preview()}
      channels={channels()}
      pending={pending()}
      error={error()}
      onConfirm={() => void confirm()}
      onCancel={props.onClose}
    />
  );
}
