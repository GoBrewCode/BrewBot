import type { SlpcChange } from "@brewbot/contracts/ipc";
import { Field, Input, Textarea } from "@brewbot/ui";
import { useText } from "@brewbot/ui/text";
import { createStore } from "solid-js";
import { SlpcFormDialog } from "./SlpcIntakeDialog";
import { buildRoomChange, canSubmitRoom, type SlpcRoomDraft } from "./slpc-board-model";

export interface SlpcRoomDialogProps {
  busy: boolean;
  error?: unknown;
  onClose: () => void;
  /** Sends the create change for an Epic. The page creates it and opens it, then closes this dialog. */
  onSubmit: (change: SlpcChange) => Promise<void>;
}

/** "New room": creates an Epic. A room is an Epic, so the type is fixed. */
export function SlpcRoomDialog(props: SlpcRoomDialogProps) {
  const { t } = useText();
  const [draft, setDraft] = createStore<SlpcRoomDraft>({ title: "", description: "" });
  return (
    <SlpcFormDialog
      title={t("slpcBoard.roomDialog.title")}
      submit={t("slpcBoard.roomDialog.submit")}
      valid={canSubmitRoom(draft)}
      busy={props.busy}
      error={props.error}
      onClose={props.onClose}
      onSubmit={() => void props.onSubmit(buildRoomChange(draft))}
    >
      <Field label={t("slpcBoard.field.title")} required>
        <Input
          value={draft.title}
          maxlength={200}
          required
          onValueChange={(value) =>
            setDraft((d) => {
              d.title = value;
            })
          }
        />
      </Field>
      <Field label={t("slpcBoard.field.description")}>
        <Textarea
          value={draft.description}
          onValueChange={(value) =>
            setDraft((d) => {
              d.description = value;
            })
          }
        />
      </Field>
    </SlpcFormDialog>
  );
}
