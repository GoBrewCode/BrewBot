import type { AddPluginInput, PluginPreview, PluginSummary, PluginUpdatePreview } from "@brewbot/contracts/ipc";
import type { PluginGroupUsage } from "@brewbot/ui/features/plugins/plugin-model";
import { createSignal, onCleanup } from "solid-js";
import type { PluginsHost } from "./plugins-port";

export type PluginsStatus = "loading" | "ready" | "error";

export function createPluginsController(
  port: PluginsHost,
  options: { message: (caught: unknown) => string; agentName: (agentId: string) => string },
) {
  const message = options.message;
  const [plugins, setPlugins] = createSignal<PluginSummary[]>([]);
  const [status, setStatus] = createSignal<PluginsStatus>("loading");
  const [error, setError] = createSignal<string | null>(null);
  const [selectedId, setSelectedId] = createSignal<string | null>(null);
  const [groups, setGroups] = createSignal<PluginGroupUsage[]>([]);
  const [groupsStatus, setGroupsStatus] = createSignal<PluginsStatus>("ready");
  const [groupsError, setGroupsError] = createSignal<string | null>(null);
  const [draft, setDraft] = createSignal<PluginPreview | null>(null);
  const [updatePreview, setUpdatePreview] = createSignal<PluginUpdatePreview | null>(null);
  const [busy, setBusy] = createSignal<string | null>(null);
  const [actionError, setActionError] = createSignal<string | null>(null);
  let disposed = false;
  let listRun = 0;
  let groupRun = 0;

  async function reload(): Promise<void> {
    const run = ++listRun;
    await Promise.resolve();
    if (disposed || run !== listRun) return;
    if (status() !== "ready") setStatus("loading");
    try {
      const next = await port.list();
      if (disposed || run !== listRun) return;
      setPlugins(next);
      setError(null);
      setStatus("ready");
    } catch (caught) {
      if (disposed || run !== listRun) return;
      setError(message(caught));
      setStatus("error");
    }
  }

  async function loadGroups(pluginId = selectedId()): Promise<void> {
    const run = ++groupRun;
    if (pluginId === null) {
      setGroups([]);
      setGroupsStatus("ready");
      return;
    }
    setGroupsStatus("loading");
    setGroupsError(null);
    try {
      const [usingIds, channels] = await Promise.all([port.groupsUsing(pluginId), port.channelNames()]);
      const found = await Promise.all(
        channels.map(async (channel): Promise<PluginGroupUsage> => {
          const installed = usingIds.includes(channel.id);
          const view = installed
            ? (await port.groupPlugins(channel.id)).find((item) => item.pluginId === pluginId)
            : undefined;
          return {
            channelId: channel.id,
            name: channel.name,
            installed,
            bots: (view?.agents ?? []).map((agent) => ({
              agentId: agent.agentId,
              name: options.agentName(agent.agentId),
              state: agent.state,
              error: agent.error,
            })),
          };
        }),
      );
      if (disposed || run !== groupRun) return;
      setGroups(found);
      setGroupsStatus("ready");
    } catch (caught) {
      if (disposed || run !== groupRun) return;
      setGroupsError(message(caught));
      setGroupsStatus("error");
    }
  }

  function select(pluginId: string | null): void {
    setSelectedId(pluginId);
    setGroups([]);
    void loadGroups(pluginId);
  }

  async function run(key: string, action: () => Promise<void>, after?: () => void): Promise<boolean> {
    setBusy(key);
    setActionError(null);
    try {
      await action();
      if (disposed) return false;
      after?.();
      await reload();
      await loadGroups();
      return true;
    } catch (caught) {
      if (!disposed) setActionError(message(caught));
      return false;
    } finally {
      if (!disposed) setBusy(null);
    }
  }

  async function openAdd(): Promise<void> {
    setActionError(null);
    try {
      const preview = await port.preview();
      if (!disposed && preview) setDraft(preview);
    } catch (caught) {
      if (!disposed) setActionError(message(caught));
    }
  }

  async function confirmAdd(skillPaths: string[]): Promise<void> {
    const current = draft();
    if (!current) return;
    const input: AddPluginInput = { draftId: current.draftId, skillPaths };
    await run("add", () =>
      port.add(input).then((added) => {
        setDraft(null);
        setSelectedId(added.id);
      }),
    );
  }

  async function openUpdate(pluginId: string): Promise<void> {
    setActionError(null);
    try {
      const preview = await port.updatePreview(pluginId);
      if (!disposed) setUpdatePreview(preview);
    } catch (caught) {
      if (!disposed) setActionError(message(caught));
    }
  }

  async function confirmUpdate(): Promise<void> {
    const draftId = updatePreview()?.draftId;
    if (!draftId) return;
    await run(
      `update:${draftId}`,
      () => port.update(draftId).then(() => undefined),
      () => setUpdatePreview(null),
    );
  }

  void reload();
  onCleanup(() => {
    disposed = true;
  });

  return {
    plugins,
    status,
    error,
    selectedId,
    groups,
    groupsStatus,
    groupsError,
    draft,
    busy,
    actionError,
    reload: () => reload(),
    select,
    reloadGroups: () => loadGroups(),
    cancelAdd: () => setDraft(null),
    openAdd,
    confirmAdd,
    updatePreview,
    openUpdate,
    confirmUpdate,
    cancelUpdate: () => setUpdatePreview(null),
    remove: (pluginId: string) =>
      run(
        `remove:${pluginId}`,
        () => port.remove(pluginId),
        () => setSelectedId(null),
      ),
    install: (channelId: string, pluginId: string) =>
      run(`install:${channelId}:${pluginId}`, () => port.install(channelId, pluginId)),
    uninstall: (channelId: string, pluginId: string) =>
      run(`uninstall:${channelId}:${pluginId}`, () => port.uninstall(channelId, pluginId)),
    retry: (channelId: string, target?: { pluginId?: string; agentId?: string }) =>
      run(`retry:${channelId}:${target?.agentId ?? target?.pluginId ?? "all"}`, () => port.retry(channelId, target)),
    dispose: () => {
      disposed = true;
    },
  };
}
