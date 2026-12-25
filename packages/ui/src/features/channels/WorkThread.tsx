import type { SlpcState } from "@brewbot/contracts/ipc";
import type { AppTextKey } from "@brewbot/i18n";
import { createSignal, For, Show } from "solid-js";
import { Badge } from "../../badge";
import { Button } from "../../button";
import type { AgentProfile } from "../../data";
import { Textarea } from "../../form";
import { ChevronRight } from "../../icons";
import { SlidingTabs } from "../../sliding-tabs";
import { useText } from "../../text";
import { AgentAvatar } from "../agents/AgentAvatar";
import { type RunStatus, RunStatusIcon } from "../conversation/RunGroup";
import { TONE_VARIANT } from "../slpc-board/SlpcItemList";
import { STATE_KEY, stateTone } from "../slpc-board/slpc-board-model";

export type WorkStepKind = "work" | "qc" | "lead";
export type WorkStepState = "queued" | "running" | "completed" | "failed" | "stopped";

export interface WorkStep {
  id: string;
  kind: WorkStepKind;
  state: WorkStepState;
  agentId: string | null;
  round: number | null;
}

const STEP_KEY = {
  work: "channel.work.step.work",
  qc: "channel.work.step.qc",
  lead: "channel.work.step.lead",
} as const satisfies Record<WorkStepKind, AppTextKey>;

const STEP_STATE_KEY = {
  queued: "channel.work.state.queued",
  running: "channel.work.state.running",
  completed: "channel.work.state.completed",
  failed: "channel.work.state.failed",
  stopped: "channel.work.state.stopped",
} as const satisfies Record<WorkStepState, AppTextKey>;

function useStepText() {
  const { t } = useText();
  return (step: WorkStep, name: string | undefined): string =>
    [
      name,
      t(STEP_KEY[step.kind]),
      step.round === null ? undefined : t("channel.work.round", { round: step.round }),
      t(STEP_STATE_KEY[step.state]),
    ]
      .filter((part) => part !== undefined)
      .join(" · ");
}

function rowStatus(step: WorkStep, state: SlpcState | undefined): RunStatus {
  if (step.state === "queued" || step.state === "running") return step.state;
  if (state === "Blocked") return "waiting";
  if (state === "Closed") return "completed";
  if (state === "Active" || state === "Resolved") return step.state === "completed" ? "queued" : step.state;
  return step.state;
}

function agentOf(agents: readonly AgentProfile[], id: string | null): AgentProfile | undefined {
  return agents.find((agent) => agent.id === id);
}

export function WorkThreadRow(props: {
  itemId: number;
  title: string | null;
  state: SlpcState | undefined;
  step: WorkStep;
  result: string;
  matches?: readonly { id: string; text: string }[];
  open: boolean;
  agents: readonly AgentProfile[];
  onOpen: () => void;
}) {
  const { t } = useText();
  const stepText = useStepText();
  const agent = () => agentOf(props.agents, props.step.agentId);
  const status = () => stepText(props.step, agent()?.name);
  return (
    <Button
      type="button"
      variant="outline"
      class="work-thread-row"
      aria-expanded={props.open ? "true" : "false"}
      onClick={() => props.onOpen()}
    >
      <Show when={agent()} fallback={<RunStatusIcon status={rowStatus(props.step, props.state)} label={status()} />}>
        {(current) => <AgentAvatar agent={current()} seed={current().avatarSeed} />}
      </Show>
      <span class="work-thread-copy">
        <span class="work-thread-title" title={props.title ?? undefined}>
          #{props.itemId} {props.title}
        </span>
        <span class="work-thread-status">
          <RunStatusIcon status={rowStatus(props.step, props.state)} label="" />
          <span>{status()}</span>
        </span>
        <Show
          when={props.matches?.length}
          fallback={
            <Show when={props.result}>
              <span class="work-thread-result" dir="auto">
                {props.result}
              </span>
            </Show>
          }
        >
          <For each={props.matches} keyed={(match) => match.id}>
            {(match) => (
              <span class="work-thread-result" dir="auto">
                {match().text}
              </span>
            )}
          </For>
        </Show>
      </span>
      <Show when={props.state}>
        {(state) => <Badge variant={TONE_VARIANT[stateTone(state())]}>{t(STATE_KEY[state()])}</Badge>}
      </Show>
      <ChevronRight class="work-thread-chevron ui-rtl-mirror" aria-hidden="true" />
    </Button>
  );
}

export function WorkStepHeading(props: { step: WorkStep; agents: readonly AgentProfile[] }) {
  const stepText = useStepText();
  return (
    <h3 class="work-step-heading">
      <RunStatusIcon status={props.step.state} label="" />
      {stepText(props.step, agentOf(props.agents, props.step.agentId)?.name)}
    </h3>
  );
}

export function WorkThreadReply(props: { onSend: (text: string) => Promise<string | null> }) {
  const { t } = useText();
  const [text, setText] = createSignal("");
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);
  let sending = false;
  const send = async () => {
    const body = text().trim();
    if (body === "" || sending) return;
    sending = true;
    setBusy(true);
    setError(null);
    const failure = await props.onSend(body);
    sending = false;
    setBusy(false);
    setError(failure);
    if (failure === null) setText("");
  };
  return (
    <form
      class="work-thread-reply"
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
    >
      <Textarea
        rows={2}
        aria-label={t("channel.work.reply")}
        placeholder={t("channel.work.reply")}
        value={text()}
        disabled={busy()}
        onValueChange={setText}
        onKeyDown={(event: KeyboardEvent) => {
          if (event.key !== "Enter" || event.shiftKey || event.isComposing) return;
          event.preventDefault();
          void send();
        }}
      />
      <Show when={error()}>
        <p class="slpc-sheet-error" role="alert">
          {error()}
        </p>
      </Show>
      <div class="work-thread-reply-actions">
        <span class="slpc-muted">{t("channel.work.reply.hint")}</span>
        <Button type="submit" size="sm" disabled={busy() || text().trim() === ""}>
          {t("composer.send.message")}
        </Button>
      </div>
    </form>
  );
}

const ALL = "all";

export function WorkThreadFilter(props: {
  agents: readonly AgentProfile[];
  value: string | null;
  onChange: (agentId: string | null) => void;
}) {
  const { t } = useText();
  return (
    <SlidingTabs.Root
      class="work-thread-filter"
      value={props.value ?? ALL}
      onChange={(value: string) => props.onChange(value === ALL ? null : value)}
    >
      <SlidingTabs.List aria-label={t("channel.work.filter")}>
        <SlidingTabs.Trigger value={ALL}>{t("channel.work.everyone")}</SlidingTabs.Trigger>
        <For each={props.agents} keyed={(agent) => agent.id}>
          {(agent) => <SlidingTabs.Trigger value={agent().id}>{agent().name}</SlidingTabs.Trigger>}
        </For>
      </SlidingTabs.List>
    </SlidingTabs.Root>
  );
}
