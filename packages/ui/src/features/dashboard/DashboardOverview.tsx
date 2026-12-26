import { INPUT_LIMITS } from "@brewbot/contracts/input-limits";
import type { AppTextKey } from "@brewbot/i18n";
import { ArrowUp, Button, Textarea } from "@brewbot/ui";
import type { AgentProfile } from "@brewbot/ui/data";
import { AgentSearchSelect, agentOf } from "@brewbot/ui/features/agents/AgentSearchSelect";
import { AgentToon } from "@brewbot/ui/features/agents/AgentToon";
import { ToonCast, ToonPodium, ToonSays, ToonSpot } from "@brewbot/ui/features/agents/ToonStage";
import { useText } from "@brewbot/ui/text";
import type { JSX } from "@solidjs/web";
import { createMemo, createStore, For, Show } from "solid-js";

export interface DashboardUpcomingRun {
  id: string;
  name: string;
  at: string;
}

export type DashboardOverviewProps = Readonly<{
  agents: readonly AgentProfile[];
  working: (agentId: string) => boolean;
  waiting: (agentId: string) => boolean;
  winners?: JSX.Element;
  upcoming: readonly DashboardUpcomingRun[] | null;
  onAdd: (agentId: string, request: string) => Promise<boolean>;
  onOpenAgent: (agentId: string) => void;
  onOpenSchedule?: (() => void) | undefined;
  harness?: JSX.Element;
}>;

const SHOWN_AGENTS = 8;
const OFFICE_LEVEL = [5, 4, 2] as const;

const IDEAS = [
  { label: "dashboard.idea.usage", request: "dashboard.empty.example.usage" },
  { label: "dashboard.idea.issues", request: "dashboard.empty.example.issues" },
  { label: "dashboard.idea.leads", request: "dashboard.empty.example.leads" },
  { label: "dashboard.idea.page", request: "dashboard.empty.example.page" },
] as const satisfies readonly { label: AppTextKey; request: AppTextKey }[];

export function DashboardOverview(props: DashboardOverviewProps) {
  const { t } = useText();
  return (
    <div class="dashboard-overview">
      <Show when={props.agents.length > 0}>
        <section class="dashboard-hero" aria-label={t("dashboard.overview.office")}>
          <OfficeStage
            agents={props.agents}
            working={props.working}
            waiting={props.waiting}
            onOpenAgent={props.onOpenAgent}
          />
          <DashboardAdd agents={props.agents} onAdd={props.onAdd} />
        </section>
      </Show>
      {props.harness}
      {props.winners}
      <section
        class={["dashboard-overview-panel", { "dashboard-wide": props.winners === undefined }]}
        aria-label={t("dashboard.overview.upcoming")}
      >
        <UpcomingPanel upcoming={props.upcoming} onOpenSchedule={props.onOpenSchedule} />
      </section>
    </div>
  );
}

function DashboardAdd(props: Pick<DashboardOverviewProps, "agents" | "onAdd">) {
  const { t } = useText();
  const [state, setState] = createStore<{ agentId: string; text: string; sending: boolean; sentTo: string }>({
    agentId: "",
    text: "",
    sending: false,
    sentTo: "",
  });
  let field: HTMLTextAreaElement | undefined;
  const agentId = createMemo(() => (agentOf(props.agents, state.agentId) ?? props.agents[0])?.id ?? "");
  const canSend = () => state.text.trim() !== "" && agentId() !== "" && !state.sending;

  async function send(): Promise<void> {
    if (!canSend()) return;
    const target = agentId();
    const name = agentOf(props.agents, target)?.name ?? target;
    setState((draft) => {
      draft.sending = true;
      draft.sentTo = "";
    });
    const sent = await props.onAdd(target, state.text.trim());
    setState((draft) => {
      draft.sending = false;
      if (!sent) return;
      draft.text = "";
      draft.sentTo = name;
    });
  }

  function chooseIdea(request: AppTextKey): void {
    setState((draft) => {
      draft.text = t(request);
      draft.sentTo = "";
    });
    field?.focus();
  }

  return (
    <form
      class="dashboard-add"
      aria-label={t("dashboard.add.title")}
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
    >
      <div class="dashboard-add-line">
        <Textarea
          ref={(element: HTMLTextAreaElement) => {
            field = element;
          }}
          rows={1}
          maxlength={INPUT_LIMITS.agentDescription}
          value={state.text}
          aria-label={t("dashboard.add.title")}
          placeholder={t("dashboard.add.placeholder")}
          onInput={(event) => {
            const text = event.currentTarget.value;
            setState((draft) => {
              draft.text = text;
              draft.sentTo = "";
            });
          }}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.shiftKey || event.isComposing) return;
            event.preventDefault();
            void send();
          }}
        />
        <AgentSearchSelect
          agents={props.agents}
          agentId={agentId()}
          label={t("dashboard.add.agent")}
          onChange={(id) =>
            setState((draft) => {
              draft.agentId = id;
            })
          }
        />
        <Button type="submit" size="sm" disabled={!canSend()}>
          <ArrowUp aria-hidden="true" />
          {t("dashboard.add.send")}
        </Button>
      </div>
      <div class="dashboard-add-actions">
        <div class="dashboard-add-ideas">
          <For each={IDEAS}>
            {(idea) => (
              <Button type="button" variant="outline" size="sm" onClick={() => chooseIdea(idea.request)}>
                {t(idea.label)}
              </Button>
            )}
          </For>
        </div>
        <span class="dashboard-add-sent" role="status">
          <Show when={state.sentTo}>{(agent) => t("dashboard.add.sent", { agent: agent() })}</Show>
        </span>
      </div>
    </form>
  );
}

function OfficeStage(props: Pick<DashboardOverviewProps, "agents" | "working" | "waiting" | "onOpenAgent">) {
  const { t, format } = useText();
  const rank = (agentId: string) => (props.waiting(agentId) ? 0 : props.working(agentId) ? 1 : 2);
  const shown = createMemo(() => [...props.agents].sort((a, b) => rank(a.id) - rank(b.id)).slice(0, SHOWN_AGENTS));
  const more = () => props.agents.length - shown().length;
  const workingCount = () => props.agents.filter((agent) => props.working(agent.id)).length;
  const stateText = (agentId: string) =>
    t(
      (["dashboard.agent.waiting", "dashboard.agent.working", "dashboard.agent.idle"] as const)[rank(agentId)] ??
        "dashboard.agent.idle",
    );
  const moreText = () => t("slpcBoard.stage.more", { count: format.number(more()) });
  return (
    <div class="toon-stage" data-open="">
      <header class="dashboard-hero-head">
        <h2>{t("dashboard.overview.office")}</h2>
        <span>{t("dashboard.overview.working", { count: workingCount(), total: props.agents.length })}</span>
      </header>
      <ToonCast>
        <For each={shown()} keyed={(agent) => agent.id}>
          {(agent) => (
            <ToonSpot>
              <Show when={props.waiting(agent().id)}>
                <ToonSays>{t("dashboard.agent.says")}</ToonSays>
              </Show>
              <Button variant="ghost" class="toon-actor" onClick={() => props.onOpenAgent(agent().id)}>
                <AgentToon agent={agent()} seed={agent().id} size="md" working={props.working(agent().id)} />
                <ToonPodium level={OFFICE_LEVEL[rank(agent().id)] ?? 2}>{stateText(agent().id)}</ToonPodium>
                <span class="toon-name">{agent().name}</span>
              </Button>
            </ToonSpot>
          )}
        </For>
        <Show when={more() > 0}>
          <li class="toon-more">{moreText()}</li>
        </Show>
      </ToonCast>
    </div>
  );
}

function UpcomingPanel(props: Pick<DashboardOverviewProps, "upcoming" | "onOpenSchedule">) {
  const { t, format } = useText();
  return (
    <>
      <header class="dashboard-overview-header">
        <h2 class="dashboard-overview-title">{t("dashboard.overview.upcoming")}</h2>
        <Show when={props.onOpenSchedule}>
          {(open) => (
            <Button variant="ghost" size="sm" onClick={() => open()()}>
              {t("dashboard.overview.openSchedule")}
            </Button>
          )}
        </Show>
      </header>
      <Show
        when={(props.upcoming?.length ?? 0) > 0}
        fallback={
          <p class="dashboard-overview-empty">
            <Show when={props.upcoming}>{t("dashboard.overview.noUpcoming")}</Show>
          </p>
        }
      >
        <ul class="dashboard-overview-list">
          <For each={props.upcoming ?? []} keyed={(run) => run.id}>
            {(run) => (
              <li class="dashboard-overview-run">
                <span class="dashboard-day" aria-hidden="true">
                  <span>{format.date(new Date(run().at), { weekday: "short" })}</span>
                  <strong>{format.date(new Date(run().at), { day: "numeric" })}</strong>
                </span>
                <span class="dashboard-overview-name">{run().name}</span>
                <time class="dashboard-overview-state" datetime={run().at}>
                  {format.date(new Date(run().at), { weekday: "short", hour: "numeric", minute: "2-digit" })}
                </time>
              </li>
            )}
          </For>
        </ul>
      </Show>
    </>
  );
}
