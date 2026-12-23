import { SLPC_ROLES, type SlpcRole } from "@brewbot/contracts/ipc";
import { NativeSelect } from "@brewbot/ui";
import { useText } from "@brewbot/ui/text";
import { For } from "solid-js";
import { pickOption, ROLE_KEY } from "./slpc-board-model";

const NONE = "";

export function SlpcRoleSelect(props: {
  agentName: string;
  value: SlpcRole | null;
  disabled?: boolean;
  onChange: (role: SlpcRole | null) => void;
}) {
  const { t } = useText();
  return (
    <NativeSelect
      class="slpc-role-select"
      aria-label={t("slpcBoard.role.for", { name: props.agentName })}
      value={props.value ?? NONE}
      disabled={props.disabled}
      onChange={(event) => {
        const role = pickOption(SLPC_ROLES, event.currentTarget.value);
        event.currentTarget.value = props.value ?? NONE;
        props.onChange(role);
      }}
    >
      <option value={NONE}>{t("slpcBoard.role.none")}</option>
      <For each={SLPC_ROLES}>{(role) => <option value={role}>{t(ROLE_KEY[role])}</option>}</For>
    </NativeSelect>
  );
}
