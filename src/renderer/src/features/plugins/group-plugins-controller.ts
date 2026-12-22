import type { ChannelPluginView, PluginSummary } from "@brewbot/contracts/ipc";
import { createSignal } from "solid-js";
import type { PluginsHost } from "./plugins-port";

export interface PendingGroupInstall {
  pluginId: string;
  name: string;
  error: string;
}

export const ROLES_PENDING_ID = "slpc-roles";

const [pendingByChannel, setPendingByChannel] = createSignal<Readonly<Record<string, readonly PendingGroupInstall[]>>>(
  {},
);

export function pendingGroupInstalls(channelId: string): readonly PendingGroupInstall[] {
  return pendingByChannel()[channelId] ?? [];
}

function setPending(channelId: string, entries: readonly PendingGroupInstall[]): void {
  setPendingByChannel((current) => ({ ...current, [channelId]: entries }));
}

export function addPendingGroupInstall(channelId: string, entry: PendingGroupInstall): void {
  setPending(channelId, [...pendingGroupInstalls(channelId), entry]);
}

function withoutPending(channelId: string, pluginId: string): void {
  setPending(
    channelId,
    pendingGroupInstalls(channelId).filter((entry) => entry.pluginId !== pluginId),
  );
}

/** Installs the chosen plugins one after the other. A failure stays on the group as a pending install; the group is not saved again. */
export async function installGroupPlugins(
  port: Pick<PluginsHost, "install">,
  channelId: string,
  plugins: readonly { pluginId: string; name: string }[],
  message: (caught: unknown) => string,
): Promise<PendingGroupInstall[]> {
  const failed: PendingGroupInstall[] = [];
  for (const plugin of plugins) {
    try {
      await port.install(channelId, plugin.pluginId);
    } catch (caught) {
      failed.push({ pluginId: plugin.pluginId, name: plugin.name, error: message(caught) });
    }
  }
  setPending(channelId, failed);
  return failed;
}

export function createGroupPluginsController(
  port: PluginsHost,
  channelId: string,
  message: (caught: unknown) => string,
) {
  const [views, setViews] = createSignal<ChannelPluginView[]>([]);
  const [library, setLibrary] = createSignal<PluginSummary[]>([]);
  const [status, setStatus] = createSignal<"loading" | "ready" | "error">("loading");
  const [error, setError] = createSignal<string | null>(null);
  const [busy, setBusy] = createSignal<string | null>(null);
  const [actionError, setActionError] = createSignal<string | null>(null);
  let disposed = false;
  let run = 0;

  async function reload(): Promise<void> {
    const current = ++run;
    await Promise.resolve();
    if (disposed || current !== run) return;
    try {
      const [installed, all] = await Promise.all([port.groupPlugins(channelId), port.list()]);
      if (disposed || current !== run) return;
      setViews(installed);
      setLibrary(all);
      setError(null);
      setStatus("ready");
    } catch (caught) {
      if (disposed || current !== run) return;
      setError(message(caught));
      setStatus("error");
    }
  }

  async function act(
    key: string,
    action: () => Promise<void>,
    onDone?: (pluginId: string | null) => void,
    pluginId?: string | null,
  ): Promise<void> {
    setBusy(key);
    setActionError(null);
    try {
      await action();
      if (disposed) return;
      onDone?.(pluginId ?? null);
      await reload();
    } catch (caught) {
      if (!disposed) setActionError(message(caught));
    } finally {
      if (!disposed) setBusy(null);
    }
  }

  return {
    views,
    library,
    status,
    error,
    busy,
    actionError,
    pending: () => pendingGroupInstalls(channelId),
    reload,
    install: (pluginId: string) =>
      act(
        `install:${pluginId}`,
        () => port.install(channelId, pluginId),
        () => withoutPending(channelId, pluginId),
        pluginId,
      ),
    uninstall: (pluginId: string) =>
      act(`remove:${pluginId}`, () => port.uninstall(channelId, pluginId), undefined, pluginId),
    retry: (target?: { pluginId?: string; agentId?: string }) =>
      act(
        `retry:${target?.agentId ?? target?.pluginId ?? "all"}`,
        () => port.retry(channelId, target),
        (pluginId) => {
          if (pluginId) withoutPending(channelId, pluginId);
        },
        target?.pluginId ?? null,
      ),
    dispose: () => {
      disposed = true;
    },
  };
}
