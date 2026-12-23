import type { PluginSummary } from "@brewbot/contracts/ipc";
import { Button, FolderPlus, Input, Puzzle } from "@brewbot/ui";
import { useText } from "@brewbot/ui/text";
import type { JSX } from "@solidjs/web";
import { createMemo, createSignal, For, Show } from "solid-js";
import { filterPlugins } from "./plugin-model";

export interface PluginsPageViewProps {
  plugins: readonly PluginSummary[];
  status: "loading" | "ready" | "error";
  error: string | null;
  adding: boolean;
  selectedId: string | null;
  onSelect: (pluginId: string | null) => void;
  onAdd: () => void;
  onRetry: () => void;
  detail?: JSX.Element;
}

export function PluginsPageView(props: PluginsPageViewProps) {
  const { t } = useText();
  const [query, setQuery] = createSignal("");
  const visible = createMemo(() => filterPlugins(props.plugins, query()));
  const hasPlugins = () => props.plugins.length > 0;
  const isEmpty = () => props.status === "ready" && !hasPlugins();
  return (
    <section
      class="plugins-page"
      data-detail={props.selectedId ? "open" : "closed"}
      aria-label={t("plugin.page.title")}
    >
      <header class="plugins-top">
        <div class="plugins-top-tools">
          <Show when={hasPlugins()}>
            <Input
              type="search"
              class="plugins-search"
              aria-label={t("plugin.page.search")}
              placeholder={t("plugin.page.search")}
              value={query()}
              onValueChange={setQuery}
            />
          </Show>
          <Show when={!isEmpty()}>
            <Button size="sm" onClick={() => props.onAdd()} disabled={props.adding || props.status !== "ready"}>
              <FolderPlus aria-hidden="true" />
              {t("plugin.page.add")}
            </Button>
          </Show>
        </div>
      </header>
      <Show
        when={!isEmpty()}
        fallback={
          <div class="plugins-state plugins-empty plugins-empty-page">
            <Puzzle aria-hidden="true" />
            <h3>{t("plugin.page.empty.title")}</h3>
            <p>{t("plugin.page.empty.description")}</p>
            <Button size="sm" onClick={() => props.onAdd()} disabled={props.adding}>
              <FolderPlus aria-hidden="true" />
              {t("plugin.page.add")}
            </Button>
          </div>
        }
      >
        <div class="plugins-body">
          <div class="plugins-list-pane">
            <Show when={props.status === "loading"}>
              <p class="plugins-state" role="status">
                {t("plugin.page.loading")}
              </p>
            </Show>
            <Show when={props.status === "error"}>
              <div class="plugins-state" role="alert">
                <p>{props.error ?? t("plugin.page.loadFailed")}</p>
                <Button variant="outline" size="sm" onClick={() => props.onRetry()}>
                  {t("common.retry")}
                </Button>
              </div>
            </Show>
            <Show when={props.status === "ready" && hasPlugins() && visible().length === 0}>
              <p class="plugins-state">{t("plugin.page.noMatches")}</p>
            </Show>
            <Show when={props.status === "ready" && visible().length > 0}>
              <ul class="plugins-list">
                <For each={visible()}>
                  {(plugin) => (
                    <li>
                      <Button
                        variant="ghost"
                        class="plugins-row"
                        aria-current={props.selectedId === plugin.id ? "true" : undefined}
                        onClick={() => props.onSelect(plugin.id)}
                      >
                        <Puzzle aria-hidden="true" />
                        <span class="plugins-row-copy">
                          <strong>{plugin.name}</strong>
                          <small>
                            {plugin.version} · {t("plugin.page.countSkills", { count: plugin.skills.length })}
                            {plugin.builtIn ? ` · ${t("plugin.page.builtIn")}` : ""}
                          </small>
                        </span>
                      </Button>
                    </li>
                  )}
                </For>
              </ul>
            </Show>
          </div>
          <div class="plugins-detail-pane">
            <Show when={props.selectedId !== null} fallback={<p class="plugins-state">{t("plugin.page.choose")}</p>}>
              {props.detail}
            </Show>
          </div>
        </div>
      </Show>
    </section>
  );
}
