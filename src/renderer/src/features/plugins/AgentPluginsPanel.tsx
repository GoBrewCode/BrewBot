import type { AgentPluginSkill, PluginSummary } from "@brewbot/contracts/ipc";
import { ConfirmDialog } from "@brewbot/ui";
import { type AgentPluginRow, AgentPluginsSection } from "@brewbot/ui/features/plugins/AgentPluginsSection";
import { useText } from "@brewbot/ui/text";
import { createSignal, onCleanup, Show } from "solid-js";
import { PluginAddFlow } from "./PluginAddFlow";
import { PluginUpdateFlow } from "./PluginUpdateFlow";
import { desktopPluginsHost } from "./plugins-port";

interface DeleteRequest {
  pluginId: string;
  name: string;
  bots: number;
  groups: number;
}

export function AgentPluginsPanel(props: {
  agentId: string;
  serverId?: string | undefined;
  canEdit: boolean;
  onChanged: () => void;
}) {
  const { t, errorMessage } = useText();
  const port = desktopPluginsHost(props.serverId);
  const [rows, setRows] = createSignal<AgentPluginRow[]>([]);
  const [adding, setAdding] = createSignal(false);
  const [updating, setUpdating] = createSignal<string | null>(null);
  const [busy, setBusy] = createSignal<string | null>(null);
  const [error, setError] = createSignal<string | null>(null);
  const [deleting, setDeleting] = createSignal<DeleteRequest | null>(null);
  let disposed = false;

  async function load(): Promise<void> {
    try {
      const [skills, library] = await Promise.all([port.agentSkills(props.agentId), port.list()]);
      if (!disposed) setRows(pluginRows(skills, library, t("plugin.bot.thisBot")));
    } catch (caught) {
      if (!disposed) setError(errorMessage(caught, t("plugin.bot.loadFailed")));
    }
  }

  async function act(key: string, action: () => Promise<void>): Promise<void> {
    setBusy(key);
    setError(null);
    try {
      await action();
      if (disposed) return;
      await load();
      props.onChanged();
    } catch (caught) {
      if (!disposed) setError(errorMessage(caught, t("plugin.bot.loadFailed")));
    } finally {
      if (!disposed) setBusy(null);
    }
  }

  async function askDelete(pluginId: string): Promise<void> {
    setError(null);
    try {
      const [bots, groups, library] = await Promise.all([
        port.agentUsage(pluginId),
        port.groupsUsing(pluginId),
        port.list(),
      ]);
      if (disposed) return;
      const name = library.find((plugin) => plugin.id === pluginId)?.name ?? pluginId;
      setDeleting({ pluginId, name, bots: bots.length, groups: groups.length });
    } catch (caught) {
      if (!disposed) setError(errorMessage(caught, t("plugin.bot.loadFailed")));
    }
  }

  void load();
  const stopListening = port.onChanged(() => void load());
  onCleanup(() => {
    disposed = true;
    stopListening();
  });

  return (
    <>
      <AgentPluginsSection
        rows={rows()}
        canEdit={props.canEdit}
        busy={busy()}
        error={error()}
        onAdd={() => setAdding(true)}
        onRemove={(pluginId) => void act(`remove:${pluginId}`, () => port.agentUninstall(props.agentId, pluginId))}
        onRetry={() => void act("retry", () => port.agentRetry(props.agentId))}
        onUpdate={(pluginId) => setUpdating(pluginId)}
        onDelete={(pluginId) => void askDelete(pluginId)}
      />
      <Show when={adding()}>
        <PluginAddFlow
          port={port}
          installedIds={rows().map((row) => row.pluginId)}
          message={(caught) => errorMessage(caught, t("plugin.bot.loadFailed"))}
          onInstall={(pluginId) => act(`install:${pluginId}`, () => port.agentInstall(props.agentId, pluginId))}
          onClose={() => setAdding(false)}
        />
      </Show>
      <Show when={updating()}>
        {(pluginId) => (
          <PluginUpdateFlow
            port={port}
            pluginId={pluginId()}
            message={(caught) => errorMessage(caught, t("plugin.bot.loadFailed"))}
            onDone={() => {
              setUpdating(null);
              void load();
              props.onChanged();
            }}
            onClose={() => setUpdating(null)}
          />
        )}
      </Show>
      <ConfirmDialog
        open={deleting() !== null}
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          const target = deleting();
          setDeleting(null);
          if (target) void act(`delete:${target.pluginId}`, () => port.remove(target.pluginId));
        }}
        title={t("plugin.bot.deleteTitle", { name: deleting()?.name ?? "" })}
        description={t("plugin.bot.deleteDescription", {
          bots: String(deleting()?.bots ?? 0),
          groups: String(deleting()?.groups ?? 0),
        })}
        confirmLabel={t("plugin.bot.deleteConfirm")}
        tone="destructive"
        initialFocus="cancel"
      />
    </>
  );
}

export function pluginRows(
  skills: readonly AgentPluginSkill[],
  library: readonly PluginSummary[],
  thisBot: string,
): AgentPluginRow[] {
  const byPlugin = new Map<string, AgentPluginSkill[]>();
  for (const skill of skills) byPlugin.set(skill.pluginId, [...(byPlugin.get(skill.pluginId) ?? []), skill]);
  return [...byPlugin].map(([pluginId, items]) => {
    const plugin = library.find((item) => item.id === pluginId);
    const own = items.some((item) => item.own);
    const channels = [...new Set(items.flatMap((item) => item.channels.map((channel) => channel.name)))];
    const failed = items.find((item) => item.error !== null || item.slug === "");
    return {
      pluginId,
      name: plugin?.name ?? pluginId,
      version: plugin?.version ?? "",
      source: [...(own ? [thisBot] : []), ...channels].join(", "),
      own,
      state: failed ? "failed" : "installed",
      error: failed?.error ?? null,
    };
  });
}
