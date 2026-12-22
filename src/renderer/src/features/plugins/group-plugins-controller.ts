import type { ChannelPluginView, PluginSummary } from "@brewbot/contracts/ipc";
import type { GroupRoleAssignment } from "@brewbot/ui/features/plugins/plugin-model";
import { createSignal } from "solid-js";
import type { PluginsHost } from "./plugins-port";

export interface PendingGroupInstall {
  pluginId: string;
  name: string;
  error: string;
  roles?: readonly GroupRoleAssignment[];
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

export async function setUpNewGroup(
  port: Pick<PluginsHost, "install" | "setRole">,
  input: {
    channelId: string;
    plugins: readonly { pluginId: string; name: string }[];
    roles: readonly GroupRoleAssignment[];
    roleName: string;
    message: (caught: unknown) => string;
  },
): Promise<number> {
  const failedPlugins = await installGroupPlugins(port, input.channelId, input.plugins, input.message);
  const failedRoles: GroupRoleAssignment[] = [];
  let roleError = "";
  for (const item of input.roles) {
    try {
      await port.setRole(input.channelId, item.agentId, item.role);
    } catch (caught) {
      failedRoles.push(item);
      if (roleError === "") roleError = input.message(caught);
    }
  }
  if (failedRoles.length > 0)
    addPendingGroupInstall(input.channelId, {
      pluginId: ROLES_PENDING_ID,
      name: input.roleName,
      error: roleError,
      roles: failedRoles,
    });
  return failedPlugins.length + (failedRoles.length > 0 ? 1 : 0);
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
    retryRoles: (roles: readonly GroupRoleAssignment[]) =>
      act(
        "retry:roles",
        async () => {
          for (const item of roles) await port.setRole(channelId, item.agentId, item.role);
        },
        () => withoutPending(channelId, ROLES_PENDING_ID),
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
