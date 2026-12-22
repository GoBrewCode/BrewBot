import { Switch } from "@brewbot/ui";
import { useText } from "@brewbot/ui/text";
import { For, Show } from "solid-js";

export interface AgentPluginSkillRow {
  skillId: string;
  name: string;
  pluginName: string;
  groups: readonly string[];
  enabled: boolean;
  disabled: boolean;
}

export interface AgentPluginSkillRowsProps {
  rows: readonly AgentPluginSkillRow[];
  canToggle: boolean;
  onToggle: (skillId: string, enabled: boolean) => void;
}

export function AgentPluginSkillRows(props: AgentPluginSkillRowsProps) {
  const { t } = useText();
  return (
    <section class="agent-plugin-skills" aria-labelledby="agent-plugin-skills-title">
      <h4 id="agent-plugin-skills-title">{t("plugin.skills.fromPlugins")}</h4>
      <For each={props.rows}>
        {(row) => (
          <div class="agent-plugin-skill-row">
            <div class="agent-plugin-skill-copy">
              <strong>{row.name}</strong>
              <small>{t("plugin.skills.from", { plugin: row.pluginName })}</small>
              <Show when={row.groups.length > 0}>
                <small>{t("plugin.skills.groups", { groups: row.groups.join(", ") })}</small>
              </Show>
            </div>
            <Show when={props.canToggle}>
              <Switch
                aria-label={row.name}
                checked={row.enabled}
                disabled={row.disabled}
                onChange={(enabled) => props.onToggle(row.skillId, enabled)}
              />
            </Show>
          </div>
        )}
      </For>
      <p class="agent-plugin-skills-note">{t("plugin.skills.changeInGroup")}</p>
    </section>
  );
}
