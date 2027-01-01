import type { PluginSummary, PluginUpdatePreview } from "@brewbot/contracts/ipc";
import {
  Alert,
  AlertDescription,
  ArrowLeft,
  Badge,
  Button,
  ConfirmDialog,
  Input,
  RefreshCw,
  Trash2,
} from "@brewbot/ui";
import { useText } from "@brewbot/ui/text";
import { createMemo, createSignal, For, Show } from "solid-js";
import { PluginUpdateDialog } from "./PluginUpdateDialog";
import { failedBotCount, filterGroups, type PluginGroupUsage } from "./plugin-model";

export interface PluginDetailViewProps {
  plugin: PluginSummary;
  groups: readonly PluginGroupUsage[];
  groupsStatus: "loading" | "ready" | "error";
  groupsError: string | null;
  busy: string | null;
  actionError: string | null;
  onBack: () => void;
  onRetryGroups: () => void;
  updatePreview: PluginUpdatePreview | null;
  onPreviewUpdate: () => Promise<unknown>;
  onConfirmUpdate: () => Promise<unknown>;
  onCancelUpdate: () => void;
  onRemove: () => Promise<unknown>;
  onInstall: (channelId: string) => void;
  onUninstall: (channelId: string) => void;
  onRetry: (channelId: string, target: { pluginId: string }) => void;
}

type Confirm = { kind: "remove" } | null;

export function PluginDetailView(props: PluginDetailViewProps) {
  const { t } = useText();
  const [query, setQuery] = createSignal("");
  const [confirm, setConfirm] = createSignal<Confirm>(null);
  const visibleGroups = createMemo(() => filterGroups(props.groups, query()));
  const affected = () => props.groups.filter((group) => group.installed);
  const pending = () => props.busy !== null;
  const plugin = () => props.plugin;
  const affectedList = () =>
    affected().length === 0 ? (
      <p>{t("plugin.affected.none")}</p>
    ) : (
      <ul class="plugin-affected">
        <For each={affected()}>
          {(group) => <li>{t("plugin.affected.line", { group: group.name, count: group.bots.length })}</li>}
        </For>
      </ul>
    );
  return (
    <article class="plugin-detail" aria-labelledby="plugin-detail-title">
      <header class="plugin-detail-head">
        <Button variant="ghost" size="sm" class="plugins-back" onClick={() => props.onBack()}>
          <ArrowLeft aria-hidden="true" />
          {t("plugin.page.back")}
        </Button>
        <div class="plugin-detail-title">
          <h3 id="plugin-detail-title">{plugin().name}</h3>
          <p class="plugin-detail-meta">
            <span>{t("plugin.detail.version", { version: plugin().version })}</span>
            <Show when={plugin().builtIn}>
              <Badge variant="secondary">{t("plugin.page.builtIn")}</Badge>
            </Show>
          </p>
        </div>
        <Show when={!plugin().builtIn}>
          <div class="plugin-detail-actions">
            <Button variant="outline" size="sm" disabled={pending()} onClick={() => void props.onPreviewUpdate()}>
              <RefreshCw aria-hidden="true" />
              {t("plugin.detail.update")}
            </Button>
            <Button variant="destructive" size="sm" disabled={pending()} onClick={() => setConfirm({ kind: "remove" })}>
              <Trash2 aria-hidden="true" />
              {t("plugin.detail.delete")}
            </Button>
          </div>
        </Show>
      </header>
      <Show when={props.actionError}>
        {(message) => (
          <Alert tone="danger" role="alert">
            <AlertDescription>{message()}</AlertDescription>
          </Alert>
        )}
      </Show>
      <Show when={plugin().description}>
        <p class="plugin-detail-description">{plugin().description}</p>
      </Show>
      <Show when={plugin().sourcePath}>
        {(path) => (
          <p class="plugin-detail-source">
            <span>{t("plugin.detail.source")}</span> <code>{path()}</code>
          </p>
        )}
      </Show>
      <section class="plugin-detail-section" aria-labelledby="plugin-detail-skills">
        <h4 id="plugin-detail-skills">{t("plugin.detail.skills")}</h4>
        <Show
          when={plugin().skills.length > 0}
          fallback={<p class="plugin-detail-empty">{t("plugin.detail.noSkills")}</p>}
        >
          <ul class="plugin-skill-list">
            <For each={plugin().skills}>
              {(skill) => (
                <li>
                  <strong>{skill.name}</strong>
                  <span>{skill.description}</span>
                </li>
              )}
            </For>
          </ul>
        </Show>
      </section>
      <section class="plugin-detail-section" aria-labelledby="plugin-detail-groups">
        <div class="plugin-detail-section-head">
          <h4 id="plugin-detail-groups">{t("plugin.detail.groups")}</h4>
          <Input
            type="search"
            class="plugins-search"
            aria-label={t("plugin.detail.groupsSearch")}
            placeholder={t("plugin.detail.groupsSearch")}
            value={query()}
            onValueChange={setQuery}
          />
        </div>
        <Show when={props.groupsStatus === "loading"}>
          <p class="plugin-detail-empty" role="status">
            {t("plugin.page.loading")}
          </p>
        </Show>
        <Show when={props.groupsStatus === "error"}>
          <div class="plugins-state" role="alert">
            <p>{props.groupsError ?? t("plugin.detail.groupsFailed")}</p>
            <Button variant="outline" size="sm" onClick={() => props.onRetryGroups()}>
              {t("common.retry")}
            </Button>
          </div>
        </Show>
        <Show when={props.groupsStatus === "ready" && props.groups.length === 0}>
          <p class="plugin-detail-empty">{t("plugin.detail.noGroups")}</p>
        </Show>
        <Show when={props.groupsStatus === "ready" && props.groups.length > 0 && visibleGroups().length === 0}>
          <p class="plugin-detail-empty">{t("plugin.detail.noGroupMatch")}</p>
        </Show>
        <Show when={props.groupsStatus === "ready" && visibleGroups().length > 0}>
          <ul class="plugin-group-list">
            <For each={visibleGroups()}>
              {(group) => {
                const failed = () => failedBotCount(group.bots);
                return (
                  <li class="plugin-group-row">
                    <div class="plugin-group-copy">
                      <strong>{group.name}</strong>
                      <Show when={group.installed}>
                        <span>{t("plugin.detail.botsInstalled", { count: group.bots.length })}</span>
                      </Show>
                      <Show when={failed() > 0}>
                        <Badge variant="destructive-light">{t("plugin.detail.botsFailed", { count: failed() })}</Badge>
                      </Show>
                    </div>
                    <div class="plugin-group-actions">
                      <Show when={group.installed && failed() > 0}>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={pending()}
                          onClick={() => props.onRetry(group.channelId, { pluginId: plugin().id })}
                        >
                          {t("plugin.group.retry")}
                        </Button>
                      </Show>
                      <Show
                        when={group.installed}
                        fallback={
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={pending()}
                            onClick={() => props.onInstall(group.channelId)}
                          >
                            {t("plugin.detail.install")}
                          </Button>
                        }
                      >
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={pending()}
                          onClick={() => props.onUninstall(group.channelId)}
                        >
                          {t("common.remove")}
                        </Button>
                      </Show>
                    </div>
                  </li>
                );
              }}
            </For>
          </ul>
        </Show>
      </section>
      <ConfirmDialog
        open={confirm() !== null}
        onCancel={() => setConfirm(null)}
        onConfirm={async () => {
          await props.onRemove();
          setConfirm(null);
        }}
        title={t("plugin.remove.title", { name: plugin().name })}
        description={
          <>
            <p>{t("plugin.remove.description")}</p>
            <p class="plugin-affected-label">{t("plugin.affected.label")}</p>
            {affectedList()}
          </>
        }
        tone="destructive"
        confirmLabel={t("plugin.remove.confirm")}
        pending={pending()}
        initialFocus="cancel"
      />
      <Show when={props.updatePreview}>
        {(preview) => (
          <PluginUpdateDialog
            preview={preview()}
            channels={props.groups.map((group) => ({ id: group.channelId, name: group.name }))}
            pending={pending()}
            error={props.actionError}
            onConfirm={() => void props.onConfirmUpdate()}
            onCancel={() => props.onCancelUpdate()}
          />
        )}
      </Show>
    </article>
  );
}
