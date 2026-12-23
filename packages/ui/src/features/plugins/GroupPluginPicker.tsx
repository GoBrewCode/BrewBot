import type { PluginSummary } from "@brewbot/contracts/ipc";
import { SLPC_ROLES, type SlpcRole } from "@brewbot/contracts/ipc";
import { Badge, Checkbox, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@brewbot/ui";
import { useText } from "@brewbot/ui/text";
import { createMemo, createSignal, For, Show } from "solid-js";
import { filterPlugins } from "./plugin-model";

export interface GroupPluginPickerProps {
  plugins: readonly PluginSummary[];
  checked: readonly string[];
  disabled: boolean;
  onToggle: (pluginId: string, checked: boolean) => void;
}

export function GroupPluginPicker(props: GroupPluginPickerProps) {
  const { t } = useText();
  const [search, setSearch] = createSignal("");
  const visible = createMemo(() => filterPlugins(props.plugins, search()));
  return (
    <fieldset class="group-plugin-picker">
      <legend>{t("plugin.create.plugins")}</legend>
      <p class="group-plugins-hint">{t("plugin.group.hint")}</p>
      <Input
        type="search"
        aria-label={t("plugin.group.searchPlugins")}
        placeholder={t("plugin.group.searchPlugins")}
        value={search()}
        onValueChange={setSearch}
      />
      <div class="group-plugin-picker-list">
        <For each={visible()}>
          {(plugin) => (
            <label class="group-plugin-choice" for={`group-plugin-${plugin.id}`}>
              <Checkbox
                id={`group-plugin-${plugin.id}`}
                disabled={props.disabled}
                checked={props.checked.includes(plugin.id)}
                onChange={(event) => props.onToggle(plugin.id, event.currentTarget.checked)}
              />
              <span class="group-plugin-choice-copy">
                <strong>{plugin.name}</strong>
                <small>{plugin.description}</small>
              </span>
              <Show when={plugin.builtIn}>
                <Badge variant="secondary">{t("plugin.page.builtIn")}</Badge>
              </Show>
            </label>
          )}
        </For>
      </div>
    </fieldset>
  );
}

export type SlpcRoleChoice = SlpcRole | "none";

const ROLE_KEY = {
  none: "plugin.role.none",
  supervisor: "slpcBoard.role.supervisor",
  lead: "slpcBoard.role.lead",
  peer: "slpcBoard.role.peer",
  qc: "slpcBoard.role.qc",
} as const;

const ROLE_CHOICES: SlpcRoleChoice[] = ["none", ...SLPC_ROLES];

export interface SlpcRoleSelectProps {
  id?: string;
  label: string;
  value: SlpcRoleChoice;
  disabled: boolean;
  supervisorTaken?: boolean;
  onChange: (role: SlpcRoleChoice) => void;
}

export function SlpcRoleSelect(props: SlpcRoleSelectProps) {
  const { t } = useText();
  return (
    <Select<SlpcRoleChoice>
      options={props.supervisorTaken ? ROLE_CHOICES.filter((role) => role !== "supervisor") : ROLE_CHOICES}
      value={props.value}
      disabled={props.disabled}
      onChange={(role) => {
        if (role && role !== props.value) props.onChange(role);
      }}
      itemComponent={(item) => <SelectItem item={item.item}>{t(ROLE_KEY[item.item.rawValue])}</SelectItem>}
    >
      <SelectTrigger id={props.id} aria-label={props.label}>
        <SelectValue<SlpcRoleChoice>>{() => t(ROLE_KEY[props.value])}</SelectValue>
      </SelectTrigger>
      <SelectContent />
    </Select>
  );
}
