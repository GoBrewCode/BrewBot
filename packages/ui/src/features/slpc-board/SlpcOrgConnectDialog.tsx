import { INPUT_LIMITS } from "@brewbot/contracts/input-limits";
import { Field, NativeSelect, Textarea } from "@brewbot/ui";
import { useText } from "@brewbot/ui/text";
import { createStore, For, Show } from "solid-js";
import { SlpcFormDialog } from "./SlpcIntakeDialog";
import { type SlpcSeat, seatKey } from "./slpc-org-seat";

export interface SlpcSeatChoice extends SlpcSeat {
  name: string;
  department: string;
}

export function SlpcOrgConnectDialog(props: {
  seats: readonly SlpcSeatChoice[];
  from: SlpcSeatChoice;
  to: SlpcSeatChoice | null;
  extendsTitle: (from: SlpcSeat) => string | null;
  busy: boolean;
  error?: unknown;
  onClose: () => void;
  onSubmit: (connection: { from: SlpcSeatChoice; to: SlpcSeatChoice; toTask: string }) => void;
}) {
  const { t } = useText();
  const [draft, setDraft] = createStore({
    from: seatKey(props.from),
    to: props.to ? seatKey(props.to) : "",
    toTask: "",
  });
  const sources = () => props.seats.filter((seat) => seat.channelId === props.from.channelId);
  const targets = () => props.seats.filter((seat) => seat.channelId !== props.from.channelId);
  const from = () => sources().find((seat) => seatKey(seat) === draft.from) ?? props.from;
  const to = () => targets().find((seat) => seatKey(seat) === draft.to);
  const extended = () => props.extendsTitle(from());
  const seatText = (seat: SlpcSeatChoice) => `${seat.name} · ${seat.department}`;
  const choice = (label: string, key: "from" | "to", seats: readonly SlpcSeatChoice[]) => (
    <Field label={label} required>
      <NativeSelect
        value={draft[key]}
        onChange={(event) =>
          setDraft((state) => {
            state[key] = event.currentTarget.value;
          })
        }
      >
        <option value="" disabled selected={draft[key] === ""}>
          {t("slpcBoard.org.choose")}
        </option>
        <For each={seats}>
          {(seat) => (
            <option value={seatKey(seat)} selected={draft[key] === seatKey(seat)}>
              {seatText(seat)}
            </option>
          )}
        </For>
      </NativeSelect>
    </Field>
  );
  return (
    <SlpcFormDialog
      title={t("slpcBoard.org.connect.title", { name: props.from.department })}
      submit={t("slpcBoard.org.connect.submit")}
      valid={to() !== undefined}
      busy={props.busy}
      error={props.error}
      onClose={props.onClose}
      onSubmit={() => {
        const target = to();
        if (!target) return;
        props.onSubmit({
          from: from(),
          to: target,
          toTask: draft.toTask.trim() || t("slpcBoard.org.connect.toTaskDefault"),
        });
      }}
    >
      <p class="slpc-muted">{t("slpcBoard.org.connect.about")}</p>
      {choice(t("slpcBoard.org.connect.from"), "from", sources())}
      <Show when={extended()}>
        {(title) => <p class="slpc-muted">{t("slpcBoard.org.connect.extends", { title: title() })}</p>}
      </Show>
      {choice(t("slpcBoard.org.connect.to"), "to", targets())}
      <Field label={t("slpcBoard.org.connect.toTask")}>
        <Textarea
          value={draft.toTask}
          placeholder={t("slpcBoard.org.connect.toTaskDefault")}
          maxlength={INPUT_LIMITS.workflowNodeText}
          onValueChange={(value) =>
            setDraft((state) => {
              state.toTask = value;
            })
          }
        />
      </Field>
    </SlpcFormDialog>
  );
}
