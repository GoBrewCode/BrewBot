import {
  type AgentProviderId,
  SLPC_ROLES,
  type SlpcRole,
  type SlpcTeamCreateInput,
  type SlpcTeamPending,
  type SlpcTeamStep,
} from "@brewbot/contracts/ipc";
import { Button, Dialog, Field, Input, NativeSelect, Textarea } from "@brewbot/ui";
import { useText } from "@brewbot/ui/text";
import { createStore, For, Show } from "solid-js";
import {
  canCreateTeam,
  type SeatChoice,
  type SeatDraft,
  type SeatDrafts,
  SLPC_TEAM_DEFAULT_NAME,
  SLPC_TEAM_GOAL_LIMIT,
  SLPC_TEAM_NAME_LIMIT,
  type SlpcTeamAgentChoice,
  type SlpcTeamModelChoice,
  type SlpcTeamStepState,
  seatDraftsFromChoices,
  stepStates,
  toCreateInput,
} from "./slpc-team-model";

const ROLE_KEY = {
  supervisor: "slpcTeam.role.supervisor",
  lead: "slpcTeam.role.lead",
  peer: "slpcTeam.role.peer",
  qc: "slpcTeam.role.qc",
} as const satisfies Record<SlpcRole, string>;

function seatValue(choice: SeatChoice): string {
  return choice.kind === "agent" ? choice.agentId : "new";
}

const STATE_TEXT_KEY = {
  done: "slpcTeam.state.done",
  running: "slpcTeam.state.running",
  failed: "slpcTeam.state.failed",
  waiting: "slpcTeam.state.waiting",
} as const satisfies Record<SlpcTeamStepState, string>;

const STEP_KEY = {
  bots: "slpcTeam.step.bots",
  group: "slpcTeam.step.group",
  roles: "slpcTeam.step.roles",
  plugin: "slpcTeam.step.plugin",
  harness: "slpcTeam.step.harness",
  goal: "slpcTeam.step.goal",
} as const satisfies Record<SlpcTeamStep, string>;

export interface SlpcTeamFailureView {
  readonly step: SlpcTeamStep;
  readonly code: string;
}

export interface SlpcTeamDialogProps {
  readonly teamId: string;
  readonly drafts: SeatDrafts;
  readonly signedIn: readonly AgentProviderId[];
  readonly agents: readonly SlpcTeamAgentChoice[];
  readonly models: readonly SlpcTeamModelChoice[];
  readonly pending: SlpcTeamPending | null;
  readonly busy: boolean;
  readonly done: readonly SlpcTeamStep[];
  readonly failure: SlpcTeamFailureView | null;
  readonly errorText: string | null;
  readonly onCreate: (input: SlpcTeamCreateInput) => void;
  readonly onStartOver: () => void;
  readonly onSignIn: () => void;
  readonly onClose: () => void;
}

interface DialogDraft {
  name: string;
  goal: string;
  seats: Record<SlpcRole, SeatDraft>;
}

export function SlpcTeamDialog(props: SlpcTeamDialogProps) {
  const { t } = useText();
  const [draft, setDraft] = createStore<DialogDraft>({
    name: SLPC_TEAM_DEFAULT_NAME,
    goal: "",
    seats: props.drafts,
  });
  const noProvider = () => props.signedIn.length === 0;
  const valid = () =>
    !noProvider() &&
    canCreateTeam({ name: draft.name, drafts: draft.seats, signedIn: props.signedIn, agents: props.agents });
  const started = () => props.done.length > 0 || props.failure !== null || props.busy;
  const steps = () => stepStates({ done: props.done, failedStep: props.failure?.step ?? null, running: props.busy });
  const submit = () => {
    if (!valid() || props.busy) return;
    props.onCreate(toCreateInput({ teamId: props.teamId, name: draft.name, goal: draft.goal, drafts: draft.seats }));
  };

  const chooseSeat = (role: SlpcRole, value: string) => {
    const choice: SeatChoice = value === "new" ? { kind: "new" } : { kind: "agent", agentId: value };
    setDraft((d) => {
      d.seats = seatDraftsFromChoices(d.seats, role, choice);
    });
  };
  const modelsFor = (provider: AgentProviderId) => props.models.filter((model) => model.provider === provider);

  return (
    <Dialog.Root open onOpenChange={(open: boolean) => !open && !props.busy && props.onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay class="ui-confirm-dialog-overlay">
          <Dialog.Content as="section" class="ui-confirm-dialog slpc-dialog slpc-team-dialog">
            <form
              class="slpc-form"
              onSubmit={(event) => {
                event.preventDefault();
                if (props.pending === null) submit();
              }}
            >
              <Dialog.Title class="slpc-dialog-title">{t("slpcTeam.title")}</Dialog.Title>
              <Show when={props.errorText}>
                <p class="slpc-sheet-error" role="alert">
                  {props.errorText}
                </p>
              </Show>
              <Show when={noProvider()}>
                <div class="slpc-team-signin">
                  <p role="status">{t("slpcTeam.noProvider")}</p>
                  <Button type="button" variant="outline" onClick={() => props.onSignIn()}>
                    {t("slpcTeam.signIn")}
                  </Button>
                </div>
              </Show>
              <Show when={props.pending !== null && !props.busy}>
                <p role="status">{t("slpcTeam.pending")}</p>
              </Show>
              <Field label={t("slpcTeam.name")} required>
                <Input
                  value={draft.name}
                  maxlength={SLPC_TEAM_NAME_LIMIT}
                  required
                  disabled={started()}
                  onValueChange={(value: string) => {
                    setDraft((d) => {
                      d.name = value;
                    });
                  }}
                />
              </Field>
              <Field label={t("slpcTeam.goal")}>
                <Textarea
                  value={draft.goal}
                  maxlength={SLPC_TEAM_GOAL_LIMIT}
                  disabled={started()}
                  onValueChange={(value: string) => {
                    setDraft((d) => {
                      d.goal = value;
                    });
                  }}
                />
              </Field>
              <table class="slpc-team-seats">
                <thead>
                  <tr>
                    <th scope="col">{t("slpcTeam.seats.role")}</th>
                    <th scope="col">{t("slpcTeam.seats.bot")}</th>
                    <th scope="col">{t("slpcTeam.seats.provider")}</th>
                    <th scope="col">{t("slpcTeam.seats.model")}</th>
                  </tr>
                </thead>
                <tbody>
                  <For each={SLPC_ROLES}>
                    {(role) => (
                      <tr data-role={role}>
                        <th scope="row">{t(ROLE_KEY[role])}</th>
                        <td>
                          <NativeSelect
                            aria-label={t("slpcTeam.seats.bot")}
                            value={seatValue(draft.seats[role].choice)}
                            disabled={started()}
                            onChange={(event) => chooseSeat(role, event.currentTarget.value)}
                          >
                            <option value="new">{t("slpcTeam.seats.newBot")}</option>
                            <For each={props.agents}>{(agent) => <option value={agent.id}>{agent.name}</option>}</For>
                          </NativeSelect>
                        </td>
                        <td>
                          <Show when={draft.seats[role].choice.kind === "new"}>
                            <NativeSelect
                              aria-label={t("slpcTeam.seats.provider")}
                              value={draft.seats[role].provider}
                              disabled={started()}
                              onChange={(event) => {
                                const provider = props.signedIn.find((item) => item === event.currentTarget.value);
                                if (provider)
                                  setDraft((d) => {
                                    d.seats[role] = { ...d.seats[role], provider };
                                  });
                              }}
                            >
                              <For each={props.signedIn}>
                                {(provider) => <option value={provider}>{provider}</option>}
                              </For>
                            </NativeSelect>
                          </Show>
                        </td>
                        <td>
                          <Show when={draft.seats[role].choice.kind === "new"}>
                            <NativeSelect
                              aria-label={t("slpcTeam.seats.model")}
                              value={draft.seats[role].model}
                              disabled={started()}
                              onChange={(event) => {
                                const model = event.currentTarget.value;
                                setDraft((d) => {
                                  d.seats[role] = { ...d.seats[role], model };
                                });
                              }}
                            >
                              <For each={modelsFor(draft.seats[role].provider)}>
                                {(model) => <option value={model.id}>{model.name}</option>}
                              </For>
                            </NativeSelect>
                          </Show>
                        </td>
                      </tr>
                    )}
                  </For>
                </tbody>
              </table>
              <Show when={started()}>
                <ol class="slpc-team-steps" aria-label={t("slpcTeam.steps")}>
                  <For each={steps()}>
                    {(entry) => (
                      <li data-state={entry.state}>
                        <span>{t(STEP_KEY[entry.step])}</span>
                        <span role="status">{t(STATE_TEXT_KEY[entry.state])}</span>
                      </li>
                    )}
                  </For>
                </ol>
              </Show>
              <div class="slpc-form-actions">
                <Button type="button" variant="ghost" disabled={props.busy} onClick={() => props.onClose()}>
                  {t("common.cancel")}
                </Button>
                <Show
                  when={props.pending !== null}
                  fallback={
                    <Button type="submit" disabled={!valid() || props.busy}>
                      {props.failure ? t("slpcTeam.continue") : t("slpcTeam.create")}
                    </Button>
                  }
                >
                  <Button type="button" variant="ghost" disabled={props.busy} onClick={() => props.onStartOver()}>
                    {t("slpcTeam.startOver")}
                  </Button>
                  <Button type="button" disabled={props.busy || !valid()} onClick={() => submit()}>
                    {t("slpcTeam.continue")}
                  </Button>
                </Show>
              </div>
            </form>
          </Dialog.Content>
        </Dialog.Overlay>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
