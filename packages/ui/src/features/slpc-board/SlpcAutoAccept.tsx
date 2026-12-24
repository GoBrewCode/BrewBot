import { Switch } from "@brewbot/ui";
import { useText } from "@brewbot/ui/text";
import { createUniqueId, Show } from "solid-js";

export interface SlpcAutoAcceptProps {
  on: boolean;
  busy: boolean;
  error?: unknown;
  onChange: (on: boolean) => void;
}

export function SlpcAutoAccept(props: SlpcAutoAcceptProps) {
  const { t, errorMessage } = useText();
  const labelId = createUniqueId();
  return (
    <div class="slpc-auto-accept" title={t("slpcBoard.autoAccept.hint")}>
      <Switch checked={props.on} disabled={props.busy} onChange={props.onChange} aria-labelledby={labelId} />
      <span id={labelId}>{t("slpcBoard.autoAccept.label")}</span>
      <Show when={props.error}>
        {(error) => (
          <span class="slpc-sheet-error" role="alert">
            {errorMessage(error(), t("slpcBoard.autoAccept.failed"))}
          </span>
        )}
      </Show>
    </div>
  );
}
