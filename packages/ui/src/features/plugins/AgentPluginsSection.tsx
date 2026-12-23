import { Alert, AlertDescription, Button, DropdownMenu, Ellipsis, Trash2, X } from "@brewbot/ui";
import { useText } from "@brewbot/ui/text";
import { For, Show } from "solid-js";

export interface AgentPluginRow {
  pluginId: string;
  name: string;
  version: string;
  source: string;
  own: boolean;
  state: "installed" | "failed";
  error: string | null;
}

export interface AgentPluginsSectionProps {
  rows: readonly AgentPluginRow[];
  canEdit: boolean;
  busy: string | null;
  error: string | null;
  onAdd: () => void;
  onRemove: (pluginId: string) => void;
  onRetry: () => void;
  onUpdate: (pluginId: string) => void;
  onDelete: (pluginId: string) => void;
}

export function AgentPluginsSection(props: AgentPluginsSectionProps) {
  const { t } = useText();
  return (
    <section class="agent-plugins" aria-labelledby="agent-plugins-title">
      <header class="agent-plugins-head">
        <h4 id="agent-plugins-title">{t("plugin.bot.title")}</h4>
        <Show when={props.canEdit}>
          <Button size="sm" variant="outline" disabled={props.busy !== null} onClick={() => props.onAdd()}>
            {t("plugin.bot.add")}
          </Button>
        </Show>
      </header>
      <Show when={props.error}>
        {(message) => (
          <Alert tone="danger" role="alert">
            <AlertDescription>{message()}</AlertDescription>
          </Alert>
        )}
      </Show>
      <Show when={props.rows.length > 0} fallback={<p class="agent-plugins-empty">{t("plugin.bot.empty")}</p>}>
        <For each={props.rows}>
          {(row) => (
            <div class="agent-plugin-row" data-plugin-id={row.pluginId}>
              <div class="agent-plugin-copy">
                <strong>{row.name}</strong>
                <small>
                  {t("plugin.bot.version", { version: row.version })} · {row.source}
                </small>
                <Show when={row.state === "failed"}>
                  <small class="agent-plugin-failed" role="status">
                    {t("plugin.bot.status.failed", { error: row.error ?? "" })}
                  </small>
                </Show>
              </div>
              <Show when={row.state === "failed" && props.canEdit}>
                <Button size="sm" variant="outline" disabled={props.busy !== null} onClick={() => props.onRetry()}>
                  {t("plugin.bot.retry")}
                </Button>
              </Show>
              <Show when={row.own && props.canEdit}>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={props.busy !== null}
                  onClick={() => props.onRemove(row.pluginId)}
                >
                  <X aria-hidden="true" />
                  {t("plugin.bot.remove")}
                </Button>
              </Show>
              <Show when={props.canEdit}>
                <DropdownMenu.Root>
                  <DropdownMenu.Trigger
                    class="agent-skill-more"
                    aria-label={t("plugin.bot.more", { name: row.name })}
                    disabled={props.busy !== null}
                  >
                    <Ellipsis />
                  </DropdownMenu.Trigger>
                  <DropdownMenu.Portal>
                    <DropdownMenu.Content class="agent-skill-menu">
                      <DropdownMenu.Item onSelect={() => props.onUpdate(row.pluginId)}>
                        {t("plugin.bot.update")}
                      </DropdownMenu.Item>
                      <DropdownMenu.Item class="ui-action-menu-danger" onSelect={() => props.onDelete(row.pluginId)}>
                        <Trash2 />
                        {t("plugin.bot.delete")}
                      </DropdownMenu.Item>
                    </DropdownMenu.Content>
                  </DropdownMenu.Portal>
                </DropdownMenu.Root>
              </Show>
            </div>
          )}
        </For>
      </Show>
      <p class="agent-plugins-trust">{t("plugin.bot.trust")}</p>
    </section>
  );
}
