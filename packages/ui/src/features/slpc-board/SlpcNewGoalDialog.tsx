import { SLPC_LIMITS, type SlpcNewGoalInput } from "@brewbot/contracts/ipc";
import { Field, Input, NativeSelect, Textarea } from "@brewbot/ui";
import { useText } from "@brewbot/ui/text";
import { createStore, For, Show } from "solid-js";
import { SlpcFormDialog } from "./SlpcIntakeDialog";
import type { SlpcGroupChoice } from "./slpc-board-model";

const COMPANY = "company";

export interface SlpcCompanyGoal {
  title: string;
  description: string;
}

export interface SlpcNewGoalDialogProps {
  groups: readonly SlpcGroupChoice[];
  channelId?: string;
  initialChannelId?: string | null;
  busy: boolean;
  error?: unknown;
  onClose: () => void;
  onSubmit: (input: SlpcNewGoalInput) => Promise<void>;
  chiefName?: string | undefined;
  onSubmitCompany?: ((goal: SlpcCompanyGoal) => Promise<void>) | undefined;
}

export function SlpcNewGoalDialog(props: SlpcNewGoalDialogProps) {
  const { t } = useText();
  const company = () => props.channelId === undefined && props.onSubmitCompany !== undefined;
  const [draft, setDraft] = createStore({
    channelId:
      props.channelId ??
      props.groups.find((group) => group.id === props.initialChannelId)?.id ??
      (company() ? COMPANY : (props.groups[0]?.id ?? "")),
    title: "",
    description: "",
  });
  const title = () => draft.title.trim();
  const valid = () => draft.channelId !== "" && title() !== "" && title().length <= SLPC_LIMITS.title;
  return (
    <SlpcFormDialog
      title={t("slpcBoard.goal.title")}
      submit={t(draft.channelId === COMPANY ? "slpcBoard.goal.sendChief" : "slpcBoard.goal.submit")}
      valid={valid()}
      busy={props.busy}
      error={props.error}
      onClose={props.onClose}
      onSubmit={() => {
        const description = draft.description.trim();
        if (draft.channelId === COMPANY) {
          void props.onSubmitCompany?.({ title: title(), description });
          return;
        }
        void props.onSubmit({
          channelId: draft.channelId,
          title: title(),
          ...(description === "" ? {} : { description }),
        });
      }}
    >
      <Show
        when={props.channelId === undefined}
        fallback={<p class="slpc-muted">{props.groups.find((group) => group.id === props.channelId)?.name ?? ""}</p>}
      >
        <Field label={t("slpcBoard.goal.group")} required>
          <NativeSelect
            value={draft.channelId}
            onChange={(event) =>
              setDraft((state) => {
                state.channelId = event.currentTarget.value;
              })
            }
          >
            <Show when={company()}>
              <option value={COMPANY} selected={draft.channelId === COMPANY}>
                {t("slpcBoard.goal.company", { name: props.chiefName ?? t("slpcBoard.role.chief") })}
              </option>
            </Show>
            <For each={props.groups}>
              {(group) => (
                <option value={group.id} selected={draft.channelId === group.id}>
                  {group.name}
                </option>
              )}
            </For>
          </NativeSelect>
        </Field>
      </Show>
      <Field label={t("slpcBoard.goal.titleField")} required>
        <Input
          value={draft.title}
          maxlength={SLPC_LIMITS.title}
          required
          onValueChange={(value) =>
            setDraft((state) => {
              state.title = value;
            })
          }
        />
      </Field>
      <Field label={t("slpcBoard.goal.details")}>
        <Textarea
          value={draft.description}
          maxlength={SLPC_LIMITS.text}
          onValueChange={(value) =>
            setDraft((state) => {
              state.description = value;
            })
          }
        />
      </Field>
    </SlpcFormDialog>
  );
}
