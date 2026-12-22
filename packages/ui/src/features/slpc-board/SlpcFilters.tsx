import { SLPC_ROLES, SLPC_STATES, SLPC_TYPES } from "@brewbot/contracts/ipc";
import { Input, NativeSelect } from "@brewbot/ui";
import { useText } from "@brewbot/ui/text";
import { For } from "solid-js";
import {
  pickOption,
  ROLE_KEY,
  type SlpcBoardAgent,
  type SlpcBoardFilter,
  STATE_KEY,
  TYPE_KEY,
} from "./slpc-board-model";

export function SlpcFilters(props: {
  filter: SlpcBoardFilter;
  agents: readonly SlpcBoardAgent[];
  onFilterChange: (filter: SlpcBoardFilter) => void;
}) {
  const { t } = useText();
  const update = (patch: Partial<SlpcBoardFilter>) => props.onFilterChange({ ...props.filter, ...patch });
  return (
    <div class="slpc-filters">
      <Input
        type="search"
        class="slpc-search"
        aria-label={t("slpcBoard.search")}
        placeholder={t("slpcBoard.search")}
        value={props.filter.text}
        onValueChange={(text) => update({ text })}
      />
      <NativeSelect
        class="slpc-select"
        aria-label={t("slpcBoard.filter.state")}
        value={props.filter.state ?? ""}
        onChange={(event) => update({ state: pickOption(SLPC_STATES, event.currentTarget.value) })}
      >
        <option value="">{t("slpcBoard.filter.any")}</option>
        <For each={SLPC_STATES}>{(state) => <option value={state}>{t(STATE_KEY[state])}</option>}</For>
      </NativeSelect>
      <NativeSelect
        class="slpc-select"
        aria-label={t("slpcBoard.filter.type")}
        value={props.filter.type ?? ""}
        onChange={(event) => update({ type: pickOption(SLPC_TYPES, event.currentTarget.value) })}
      >
        <option value="">{t("slpcBoard.filter.any")}</option>
        <For each={SLPC_TYPES}>{(type) => <option value={type}>{t(TYPE_KEY[type])}</option>}</For>
      </NativeSelect>
      <NativeSelect
        class="slpc-select"
        aria-label={t("slpcBoard.filter.role")}
        value={props.filter.role ?? ""}
        onChange={(event) => update({ role: pickOption(SLPC_ROLES, event.currentTarget.value) })}
      >
        <option value="">{t("slpcBoard.filter.any")}</option>
        <For each={SLPC_ROLES}>{(role) => <option value={role}>{t(ROLE_KEY[role])}</option>}</For>
      </NativeSelect>
      <NativeSelect
        class="slpc-select"
        aria-label={t("slpcBoard.filter.owner")}
        value={props.filter.assigneeAgentId ?? ""}
        onChange={(event) => update({ assigneeAgentId: event.currentTarget.value || null })}
      >
        <option value="">{t("slpcBoard.filter.anyOwner")}</option>
        <For each={props.agents}>{(agent) => <option value={agent.id}>{agent.name}</option>}</For>
      </NativeSelect>
    </div>
  );
}
