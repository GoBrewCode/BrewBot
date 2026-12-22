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
import { filterPlugins } from "./plugin-model";

export interface GroupPendingInstall {
  pluginId: string;
  name: string;
  error: string;
}

export interface GroupPluginsSectionProps {
  memberIds: readonly string[];
  agentName: (agentId: string) => string;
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
              {t("plugin.group.installFailed", { name: entry.name, error: entry.error })}
            </AlertDescription>
            <Show when={entry.pluginId !== ""}>
              <Button size="sm" variant="outline" disabled={pending()} onClick={() => props.onInstall(entry.pluginId)}>
                {t("plugin.group.retry")}
              </Button>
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
          {(plugin) => (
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
              <ul class="group-plugin-bots">
                <For each={props.memberIds}>
                  {(agentId) => {
                    const status = () => plugin.agents.find((agent) => agent.agentId === agentId);
                    return (
                      <li class="group-plugin-bot">
                        <span class="group-plugin-bot-name">{props.agentName(agentId)}</span>
                        <Show
                          when={status()}
                          fallback={<Badge variant="secondary">{t("plugin.group.bot.waiting")}</Badge>}
                        >
                          {(current) => (
                            <Show
                              when={current().state === "installed"}
                              fallback={
                                <>
                                  <Badge variant="destructive-light">
                                    {t("plugin.group.bot.failed", { error: current().error ?? "" })}
                                  </Badge>
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    aria-label={t("plugin.group.retryBot", { name: props.agentName(agentId) })}
                                    disabled={pending()}
                                    onClick={() => props.onRetry({ pluginId: plugin.pluginId, agentId })}
                                  >
                                    {t("plugin.group.retry")}
                                  </Button>
                                </>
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
            </article>
          )}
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
