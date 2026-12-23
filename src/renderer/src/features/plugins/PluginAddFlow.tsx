import type { PluginPreview, PluginSummary } from "@brewbot/contracts/ipc";
import { PluginAddDialog } from "@brewbot/ui/features/plugins/PluginAddDialog";
import { createSignal, onCleanup } from "solid-js";
import type { PluginsHost } from "./plugins-port";

export interface PluginAddFlowProps {
  port: PluginsHost;
  installedIds: readonly string[];
  message: (caught: unknown) => string;
  onInstall: (pluginId: string) => Promise<void>;
  onClose: () => void;
}

export function PluginAddFlow(props: PluginAddFlowProps) {
  const [preview, setPreview] = createSignal<PluginPreview | null>(null);
  const [library, setLibrary] = createSignal<PluginSummary[]>([]);
  const [pending, setPending] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);
  let disposed = false;
  onCleanup(() => {
    disposed = true;
  });
  void props.port.list().then(
    (plugins) => {
      if (!disposed) setLibrary(plugins);
    },
    () => undefined,
  );

  async function run(action: () => Promise<void>): Promise<void> {
    setPending(true);
    setError(null);
    try {
      await action();
    } catch (caught) {
      if (!disposed) setError(props.message(caught));
    } finally {
      if (!disposed) setPending(false);
    }
  }

  async function installAndClose(pluginId: string): Promise<void> {
    await props.onInstall(pluginId);
    if (!disposed) props.onClose();
  }

  return (
    <PluginAddDialog
      preview={preview()}
      pending={pending()}
      error={error()}
      library={library().map((plugin) => ({
        pluginId: plugin.id,
        name: plugin.name,
        version: plugin.version,
        installed: props.installedIds.includes(plugin.id),
      }))}
      onCancel={props.onClose}
      onBack={() => setPreview(null)}
      onChooseFolder={() =>
        void run(async () => {
          const chosen = await props.port.preview();
          if (chosen) setPreview(chosen);
        })
      }
      onPreviewLink={(link) =>
        void run(async () => {
          setPreview(await props.port.previewGithub(link));
        })
      }
      onInstallLibrary={(pluginId) => void run(() => installAndClose(pluginId))}
      onSubmit={(skillPaths) =>
        void run(async () => {
          const draft = preview();
          if (!draft) return;
          const added = await props.port.add({ draftId: draft.draftId, skillPaths });
          await installAndClose(added.id);
        })
      }
    />
  );
}
