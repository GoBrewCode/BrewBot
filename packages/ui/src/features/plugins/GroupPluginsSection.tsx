import type { ChannelPluginView, PluginSummary } from "@brewbot/contracts/ipc";
import {
  Alert,
  AlertDescription,
  Badge,
  Button,
  buttonVariants,
  ConfirmDialog,
  Input,
  Popover,
  Puzzle,
  RefreshCw,
  Trash2,
} from "@brewbot/ui";
import { useText } from "@brewbot/ui/text";
import { createMemo, createSignal, For, Show } from "solid-js";
import type { AgentProfile } from "../../data";
import { AgentAvatar } from "../agents/AgentAvatar";
import { filterPlugins, type GroupRoleAssignment } from "./plugin-model";

export interface GroupPendingInstall {
  pluginId: string;
  name: string;
  error: string;
  roles?: readonly GroupRoleAssignment[];
}

export interface GroupPluginsSectionProps {
  memberIds: readonly string[];
  agentName: (agentId: string) => string;
  agentProfile?: (agentId: string) => AgentProfile | undefined;
  installed: readonly ChannelPluginView[];
  library: readonly PluginSummary[];
  status: "loading" | "ready" | "error";
  error: string | null;
  busy: string | null;
  actionError: string | null;
  pending: readonly GroupPendingInstall[];
  onReload: () => void;
  onInstall: (pluginId: string) => void;
  onUninstall: (pluginId: string) => void;
  onRetry: (target?: { pluginId?: string; agentId?: string }) => void;
  onRetryRoles: (roles: readonly GroupRoleAssignment[]) => void;
  onAddNew?: () => void;
}

export function GroupPluginsSection(props: GroupPluginsSectionProps) {
  const { t } = useText();
  const [removing, setRemoving] = createSignal<ChannelPluginView | null>(null);
  const [open, setOpen] = createSignal(false);
  const [search, setSearch] = createSignal("");
  const installedIds = createMemo(() => new Set(props.installed.map((plugin) => plugin.pluginId)));
  const addable = createMemo(() =>
    filterPlugins(
      props.library.filter((plugin) => !installedIds().has(plugin.id)),
      search(),
    ),
  );
  const failedCount = createMemo(() =>
    props.installed.reduce(
      (total, plugin) => total + plugin.agents.filter((agent) => agent.state === "failed").length,
      0,
    ),
  );
  const pending = () => props.busy !== null;
  const summaryOf = (plugin: ChannelPluginView) => {
    const states = props.memberIds.map((agentId) => plugin.agents.find((agent) => agent.agentId === agentId)?.state);
    return {
      installed: states.filter((state) => state === "installed").length,
      failed: states.filter((state) => state === "failed").length,
      waiting: states.filter((state) => state === undefined).length,
    };
  };
  const failedBots = (plugin: ChannelPluginView) =>
    props.memberIds.flatMap((agentId) => {
      const status = plugin.agents.find((agent) => agent.agentId === agentId);
      return status?.state === "failed" ? [{ agentId, error: status.error ?? "" }] : [];
    });
  return (
    <section class="group-plugins" aria-labelledby="group-plugins-title">
      <header class="group-plugins-head">
        <h3 id="group-plugins-title">{t("plugin.group.title")}</h3>
        <div class="group-plugins-tools">
          <Show when={failedCount() > 1}>
            <Button size="sm" variant="outline" disabled={pending()} onClick={() => props.onRetry()}>
              <RefreshCw aria-hidden="true" />
              {t("plugin.group.retryAll")}
            </Button>
          </Show>
          <Show when={props.onAddNew}>
            <Button size="sm" variant="outline" disabled={pending()} onClick={() => props.onAddNew?.()}>
              {t("plugin.group.addNew")}
            </Button>
          </Show>
          <Popover.Root open={open()} onOpenChange={(next) => setOpen(next)}>
            <Popover.Trigger
              class={buttonVariants({ variant: "outline", size: "sm" })}
              disabled={pending() || props.status !== "ready"}
            >
              {t("plugin.group.add")}
            </Popover.Trigger>
            <Popover.Portal>
              <Popover.Content class="ui-action-menu group-plugins-menu">
                <Popover.Title class="sr-only">{t("plugin.group.add")}</Popover.Title>
                <Input
                  type="search"
                  aria-label={t("plugin.group.searchPlugins")}
                  placeholder={t("plugin.group.searchPlugins")}
                  value={search()}
                  onValueChange={setSearch}
                />
                <div class="group-plugins-options">
                  <For each={addable()}>
                    {(plugin) => (
                      <Button
                        variant="ghost"
                        class="group-plugins-option"
                        onClick={() => {
                          setOpen(false);
                          props.onInstall(plugin.id);
                        }}
                      >
                        <span>{plugin.name}</span>
                        <small>{plugin.version}</small>
                      </Button>
                    )}
                  </For>
                  <Show when={addable().length === 0}>
                    <p class="group-plugins-empty">{t("plugin.group.noPluginsLeft")}</p>
                  </Show>
                </div>
              </Popover.Content>
            </Popover.Portal>
          </Popover.Root>
        </div>
      </header>
      <p class="group-plugins-hint">{t("plugin.group.hint")}</p>
      <Show when={props.status === "loading"}>
        <p class="group-plugins-state" role="status">
          {t("plugin.page.loading")}
        </p>
      </Show>
      <Show when={props.status === "error"}>
        <div class="group-plugins-state" role="alert">
          <p>{props.error ?? t("plugin.group.loadFailed")}</p>
          <Button variant="outline" size="sm" onClick={() => props.onReload()}>
            {t("common.retry")}
          </Button>
        </div>
      </Show>
      <Show when={props.actionError}>
        {(message) => (
          <Alert tone="danger" role="alert">
            <AlertDescription>{message()}</AlertDescription>
          </Alert>
        )}
      </Show>
      <For each={props.pending}>
        {(entry) => (
          <Alert tone="danger" role="alert" class="group-plugins-pending">
            <AlertDescription>
              {entry.roles
                ? t("plugin.group.rolesFailed", { error: entry.error })
                : t("plugin.group.installFailed", { name: entry.name, error: entry.error })}
            </AlertDescription>
            <Show
              when={entry.roles}
              fallback={
                <Show when={entry.pluginId !== ""}>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={pending()}
                    onClick={() => props.onInstall(entry.pluginId)}
                  >
                    {t("plugin.group.retry")}
                  </Button>
                </Show>
              }
            >
              {(roles) => (
                <Button size="sm" variant="outline" disabled={pending()} onClick={() => props.onRetryRoles(roles())}>
                  {t("plugin.group.retry")}
                </Button>
              )}
            </Show>
          </Alert>
        )}
      </For>
      <Show when={props.status === "ready" && props.installed.length === 0}>
        <div class="group-plugins-state">
          <Puzzle aria-hidden="true" />
          <p>{t("plugin.group.empty")}</p>
        </div>
      </Show>
      <Show when={props.status === "ready"}>
        <For each={props.installed}>
          {(plugin) => {
            const summary = () => summaryOf(plugin);
            return (
              <article class="group-plugin" aria-label={plugin.name}>
                <header class="group-plugin-head">
                  <div>
                    <strong>{plugin.name}</strong>
                    <small>{t("plugin.detail.version", { version: plugin.version })}</small>
                  </div>
                  <Button size="sm" variant="ghost" disabled={pending()} onClick={() => setRemoving(plugin)}>
                    <Trash2 aria-hidden="true" />
                    {t("common.remove")}
                  </Button>
                </header>
                <p class="group-plugin-summary">
                  {t("plugin.group.summary", {
                    installed: summary().installed,
                    failed: summary().failed,
                    waiting: summary().waiting,
                  })}
                </p>
                <Show when={failedBots(plugin).length > 0}>
                  <ul class="group-plugin-bots group-plugin-failed">
                    <For each={failedBots(plugin)}>
                      {(bot) => (
                        <li class="group-plugin-bot">
                          <Show when={props.agentProfile?.(bot.agentId)}>
                            {(agent) => <AgentAvatar agent={agent()} />}
                          </Show>
                          <span class="group-plugin-bot-name">{props.agentName(bot.agentId)}</span>
                          <Badge variant="destructive-light" class="group-plugin-reason">
                            {t("plugin.group.bot.failed", { error: bot.error })}
                          </Badge>
                          <Button
                            size="sm"
                            variant="outline"
                            aria-label={t("plugin.group.retryBot", { name: props.agentName(bot.agentId) })}
                            disabled={pending()}
                            onClick={() => props.onRetry({ pluginId: plugin.pluginId, agentId: bot.agentId })}
                          >
                            {t("plugin.group.retry")}
                          </Button>
                        </li>
                      )}
                    </For>
                  </ul>
                </Show>
                <details class="group-plugin-all">
                  <summary>{t("plugin.group.allBots")}</summary>
                  <ul class="group-plugin-bots">
                    <For each={props.memberIds}>
                      {(agentId) => {
                        const status = () => plugin.agents.find((agent) => agent.agentId === agentId);
                        return (
                          <li class="group-plugin-bot">
                            <Show when={props.agentProfile?.(agentId)}>
                              {(agent) => <AgentAvatar agent={agent()} />}
                            </Show>
                            <span class="group-plugin-bot-name">{props.agentName(agentId)}</span>
                            <Show
                              when={status()}
                              fallback={<Badge variant="secondary">{t("plugin.group.bot.waiting")}</Badge>}
                            >
                              {(current) => (
                                <Show
                                  when={current().state === "installed"}
                                  fallback={
                                    <Badge variant="destructive-light">{t("plugin.group.bot.failedShort")}</Badge>
                                  }
                                >
                                  <Badge variant="success-light">{t("plugin.group.bot.installed")}</Badge>
                                </Show>
                              )}
                            </Show>
                          </li>
                        );
                      }}
                    </For>
                  </ul>
                </details>
              </article>
            );
          }}
        </For>
      </Show>
      <ConfirmDialog
        open={removing() !== null}
        onCancel={() => setRemoving(null)}
        onConfirm={() => {
          const target = removing();
          setRemoving(null);
          if (target) props.onUninstall(target.pluginId);
        }}
        title={t("plugin.group.removeTitle", { name: removing()?.name ?? "" })}
        description={t("plugin.group.removeDescription")}
        confirmLabel={t("plugin.group.removeConfirm")}
        tone="destructive"
        initialFocus="cancel"
      />
    </section>
  );
}
