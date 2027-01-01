import { SLPC_ROLES, SLPC_TYPES } from "@brewbot/contracts/ipc";
import { Button, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@brewbot/ui";
import { useText } from "@brewbot/ui/text";
import { createSignal, Show } from "solid-js";
import {
  EMPTY_SLPC_FILTER,
  isFilterEmpty,
  pickOption,
  ROLE_KEY,
  type SlpcBoardAgent,
  type SlpcBoardFilter,
  type SlpcParentChoice,
  TYPE_KEY,
} from "./slpc-board-model";

const ALL = "__all__";

interface SlpcFilterChoice {
  value: string;
  label: string;
}

function SlpcFilterSelect(props: {
  name: string;
  allLabel: string;
  value: string | null;
  choices: readonly SlpcFilterChoice[];
  onChange: (value: string | null) => void;
}) {
  const current = () => props.value ?? ALL;
  const options = () => [ALL, ...props.choices.map((choice) => choice.value)];
  const labelOf = (value: string) =>
    value === ALL ? props.allLabel : (props.choices.find((choice) => choice.value === value)?.label ?? value);
  return (
    <Select<string>
      class="slpc-filter"
      options={options()}
      value={current()}
      onChange={(next) => {
        if (next === null || next === undefined || next === current()) return;
        props.onChange(next === ALL ? null : next);
      }}
      itemComponent={(item) => <SelectItem item={item.item}>{labelOf(item.item.rawValue)}</SelectItem>}
    >
      <SelectTrigger size="sm" class="slpc-filter-trigger">
        <SelectValue<string>>
          {() => (props.value === null ? props.name : `${props.name}: ${labelOf(current())}`)}
        </SelectValue>
      </SelectTrigger>
      <SelectContent />
    </Select>
  );
}

export function SlpcFilters(props: {
  filter: SlpcBoardFilter;
  agents: readonly SlpcBoardAgent[];
  parents: readonly SlpcParentChoice[];
  onFilterChange: (filter: SlpcBoardFilter) => void;
  searchPlaceholder?: string;
}) {
  const { t } = useText();
  const [open, setOpen] = createSignal(false);
  const chosen = () =>
    [props.filter.type, props.filter.role, props.filter.parentId, props.filter.assigneeAgentId].some(
      (value) => value !== null,
    );
  const shown = () => open() || chosen();
  const update = (patch: Partial<SlpcBoardFilter>) => props.onFilterChange({ ...props.filter, ...patch });
  const typeChoices = () => SLPC_TYPES.map((type) => ({ value: type, label: t(TYPE_KEY[type]) }));
  const roleChoices = () => SLPC_ROLES.map((role) => ({ value: role, label: t(ROLE_KEY[role]) }));
  const parentChoices = () =>
    props.parents.map((parent) => ({ value: String(parent.id), label: `#${parent.id} ${parent.title}` }));
  const assigneeChoices = () => props.agents.map((agent) => ({ value: agent.id, label: agent.name }));
  const parentValue = () => (props.filter.parentId === null ? null : String(props.filter.parentId));
  return (
    <div class="slpc-filters" role="toolbar" aria-label={t("slpcBoard.filters.label")}>
      <Input
        type="search"
        class="slpc-search"
        aria-label={t("slpcBoard.search")}
        placeholder={props.searchPlaceholder ?? t("slpcBoard.search")}
        value={props.filter.text}
        onValueChange={(text) => update({ text })}
      />
      <Button
        variant="outline"
        size="sm"
        aria-expanded={shown() ? "true" : "false"}
        disabled={chosen()}
        onClick={() => setOpen(!open())}
      >
        {t("slpcBoard.filters.label")}
      </Button>
      <Show when={shown()}>
        <SlpcFilterSelect
          name={t("slpcBoard.filter.type")}
          allLabel={t("slpcBoard.filter.any")}
          value={props.filter.type}
          choices={typeChoices()}
          onChange={(type) => update({ type: pickOption(SLPC_TYPES, type ?? "") })}
        />
        <SlpcFilterSelect
          name={t("slpcBoard.filter.role")}
          allLabel={t("slpcBoard.filter.any")}
          value={props.filter.role}
          choices={roleChoices()}
          onChange={(role) => update({ role: pickOption(SLPC_ROLES, role ?? "") })}
        />
        <SlpcFilterSelect
          name={t("slpcBoard.filter.parent")}
          allLabel={t("slpcBoard.filter.any")}
          value={parentValue()}
          choices={parentChoices()}
          onChange={(parent) => update({ parentId: parent === null ? null : Number(parent) })}
        />
        <SlpcFilterSelect
          name={t("slpcBoard.filter.assignee")}
          allLabel={t("slpcBoard.filter.anyOwner")}
          value={props.filter.assigneeAgentId}
          choices={assigneeChoices()}
          onChange={(assigneeAgentId) => update({ assigneeAgentId })}
        />
      </Show>
      <Show when={!isFilterEmpty(props.filter)}>
        <Button
          variant="ghost"
          size="sm"
          class="slpc-clear"
          onClick={() => props.onFilterChange({ ...EMPTY_SLPC_FILTER, channelId: props.filter.channelId })}
        >
          {t("slpcBoard.filter.clear")}
        </Button>
      </Show>
    </div>
  );
}
