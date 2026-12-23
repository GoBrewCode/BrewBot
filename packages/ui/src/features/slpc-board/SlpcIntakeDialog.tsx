import { SLPC_LANES, SLPC_TYPES, type SlpcChange, type SlpcLane } from "@brewbot/contracts/ipc";
import { Button, Dialog, Field, NativeSelect, Textarea } from "@brewbot/ui";
import { useText } from "@brewbot/ui/text";
import type { JSX } from "@solidjs/web";
import { createStore, For, Show } from "solid-js";
import {
  buildIntakeChange,
  canSubmitIntake,
  pickOption,
  type SlpcGroupChoice,
  type SlpcIntakeDraft,
  type SlpcParentChoice,
  TYPE_KEY,
} from "./slpc-board-model";

const LANE_KEY = {
  tiny: "slpcBoard.intake.lane.tiny",
  normal: "slpcBoard.intake.lane.normal",
  high_risk: "slpcBoard.intake.lane.highRisk",
} as const satisfies Record<SlpcLane, string>;

export function SlpcFormDialog(props: {
  title: string;
  submit: string;
  valid: boolean;
  busy: boolean;
  error?: unknown;
  onClose: () => void;
  onSubmit: () => void;
  children: JSX.Element;
}) {
  const { t, errorMessage } = useText();
  return (
    <Dialog.Root open onOpenChange={(open: boolean) => !open && props.onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay class="ui-confirm-dialog-overlay">
          <Dialog.Content as="section" class="ui-confirm-dialog slpc-dialog">
            <form
              class="slpc-form"
              onSubmit={(event) => {
                event.preventDefault();
                if (props.valid && !props.busy) props.onSubmit();
              }}
            >
              <Dialog.Title class="slpc-dialog-title">{props.title}</Dialog.Title>
              <Show when={props.error}>
                <p class="slpc-sheet-error" role="alert">
                  {errorMessage(props.error, t("slpcBoard.sheet.error"))}
                </p>
              </Show>
              {props.children}
              <div class="slpc-form-actions">
                <Button type="button" variant="ghost" onClick={() => props.onClose()}>
                  {t("common.cancel")}
                </Button>
                <Button type="submit" disabled={!props.valid || props.busy}>
                  {props.submit}
                </Button>
              </div>
            </form>
          </Dialog.Content>
        </Dialog.Overlay>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export interface SlpcIntakeDialogProps {
  parents: readonly SlpcParentChoice[];
  groups: readonly SlpcGroupChoice[];
  channelId: string | null;
  busy: boolean;
  error?: unknown;
  onClose: () => void;
  onSubmit: (change: SlpcChange) => Promise<void>;
}

export function SlpcIntakeDialog(props: SlpcIntakeDialogProps) {
  const { t } = useText();
  const [draft, setDraft] = createStore<SlpcIntakeDraft>({
    summary: "",
    workType: "Task",
    lane: "normal",
    parentId: null,
    channelId: props.channelId,
  });
  const parents = () =>
    props.parents.filter((parent) => parent.channelId === null || parent.channelId === draft.channelId);
  const valid = () => canSubmitIntake(draft);
  return (
    <SlpcFormDialog
      title={t("slpcBoard.intake.title")}
      submit={t("slpcBoard.intake.submit")}
      valid={valid()}
      busy={props.busy}
      error={props.error}
      onClose={props.onClose}
      onSubmit={() => void props.onSubmit(buildIntakeChange(draft))}
    >
      <Field label={t("slpcBoard.intake.summary")} required>
        <Textarea
          value={draft.summary}
          maxlength={4000}
          required
          onValueChange={(value) =>
            setDraft((d) => {
              d.summary = value;
            })
          }
        />
      </Field>
      <Field label={t("slpcBoard.sheet.group")}>
        <NativeSelect
          value={draft.channelId ?? ""}
          onChange={(event) =>
            setDraft((d) => {
              d.channelId = event.currentTarget.value === "" ? null : event.currentTarget.value;
              d.parentId = null;
            })
          }
        >
          <option value="">{t("slpcBoard.group.none")}</option>
          <For each={props.groups}>
            {(group) => (
              <option value={group.id} selected={draft.channelId === group.id}>
                {group.name}
              </option>
            )}
          </For>
        </NativeSelect>
      </Field>
      <Field label={t("slpcBoard.intake.type")}>
        <NativeSelect
          value={draft.workType}
          onChange={(event) =>
            setDraft((d) => {
              d.workType = pickOption(SLPC_TYPES, event.currentTarget.value) ?? "Task";
            })
          }
        >
          <For each={SLPC_TYPES}>{(type) => <option value={type}>{t(TYPE_KEY[type])}</option>}</For>
        </NativeSelect>
      </Field>
      <Field label={t("slpcBoard.intake.lane")}>
        <NativeSelect
          value={draft.lane}
          onChange={(event) => {
            const lane = SLPC_LANES.find((candidate) => candidate === event.currentTarget.value);
            if (lane)
              setDraft((d) => {
                d.lane = lane;
              });
          }}
        >
          <For each={SLPC_LANES}>{(lane) => <option value={lane}>{t(LANE_KEY[lane])}</option>}</For>
        </NativeSelect>
      </Field>
      <Field label={t("slpcBoard.field.parent")}>
        <NativeSelect
          value={draft.parentId === null ? "" : String(draft.parentId)}
          onChange={(event) =>
            setDraft((d) => {
              d.parentId = event.currentTarget.value === "" ? null : Number(event.currentTarget.value);
            })
          }
        >
          <option value="">{t("slpcBoard.field.parent.none")}</option>
          <For each={parents()}>
            {(parent) => (
              <option
                value={String(parent.id)}
                selected={draft.parentId === parent.id}
              >{`#${parent.id} ${parent.title}`}</option>
            )}
          </For>
        </NativeSelect>
      </Field>
    </SlpcFormDialog>
  );
}
