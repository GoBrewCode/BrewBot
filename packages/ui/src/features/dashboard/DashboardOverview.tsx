import { INPUT_LIMITS } from "@brewbot/contracts/input-limits";
import type { AppTextKey } from "@brewbot/i18n";
import { ArrowUp, Button, CalendarClock, Textarea } from "@brewbot/ui";
import type { AgentProfile } from "@brewbot/ui/data";
import { AgentAvatar } from "@brewbot/ui/features/agents/AgentAvatar";
import { AgentSearchSelect, agentOf } from "@brewbot/ui/features/agents/AgentSearchSelect";
import { useText } from "@brewbot/ui/text";
import type { JSX } from "@solidjs/web";
import { createMemo, createStore, For, Show } from "solid-js";
import { createClock, upcomingTime } from "./dashboard-time";

export interface DashboardUpcomingRun {
  id: string;
  name: string;
  at: string;
}

export type DashboardOverviewProps = Readonly<{
  agents: readonly AgentProfile[];
  working: (agentId: string) => boolean;
  upcoming: readonly DashboardUpcomingRun[] | null;
  onAdd: (agentId: string, request: string) => Promise<boolean>;
  onOpenAgent: (agentId: string) => void;
  onOpenSchedule?: (() => void) | undefined;
  harness?: JSX.Element;
}>;

const SHOWN_AGENTS = 5;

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
      {props.harness}
      <Show when={props.agents.length > 0}>
        <DashboardAdd agents={props.agents} onAdd={props.onAdd} />
      </Show>
      <section class="dashboard-overview-panel" aria-label={t("dashboard.overview.agents")}>
        <AgentsPanel agents={props.agents} working={props.working} onOpenAgent={props.onOpenAgent} />
      </section>
      <section class="dashboard-overview-panel" aria-label={t("dashboard.overview.upcoming")}>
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
      class="dashboard-overview-panel dashboard-add"
      aria-label={t("dashboard.add.title")}
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
    >
      <h2 class="dashboard-overview-title">{t("dashboard.add.title")}</h2>
      <Textarea
        ref={(element: HTMLTextAreaElement) => {
          field = element;
        }}
        rows={2}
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
    </form>
  );
}

function AgentsPanel(props: Pick<DashboardOverviewProps, "agents" | "working" | "onOpenAgent">) {
  const { t } = useText();
  const shown = createMemo(() =>
    [...props.agents].sort((a, b) => Number(props.working(b.id)) - Number(props.working(a.id))).slice(0, SHOWN_AGENTS),
  );
  const workingCount = () => props.agents.filter((agent) => props.working(agent.id)).length;
  return (
    <>
      <header class="dashboard-overview-header">
        <h2 class="dashboard-overview-title">{t("dashboard.overview.agents")}</h2>
        <span class="dashboard-overview-note">
          {t("dashboard.overview.working", { count: workingCount(), total: props.agents.length })}
        </span>
      </header>
      <ul class="dashboard-overview-list">
        <For each={shown()} keyed={(agent) => agent.id}>
          {(agent) => {
            const working = () => props.working(agent().id);
            const mood = () => (working() ? "working" : "idle");
            return (
              <li>
                <Button variant="ghost" class="dashboard-overview-row" onClick={() => props.onOpenAgent(agent().id)}>
                  <AgentAvatar agent={agent()} motion="idle" mood={mood()} class="dashboard-overview-avatar" />
                  <span class="dashboard-overview-name">{agent().name}</span>
                  <span class="dashboard-overview-state" data-working={working() ? "" : undefined}>
                    {working() ? t("dashboard.agent.working") : t("dashboard.agent.idle")}
                  </span>
                </Button>
              </li>
            );
          }}
        </For>
      </ul>
    </>
  );
}

function UpcomingPanel(props: Pick<DashboardOverviewProps, "upcoming" | "onOpenSchedule">) {
  const { t, locale } = useText();
  const now = createClock();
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
                <CalendarClock aria-hidden="true" />
                <span class="dashboard-overview-name">{run().name}</span>
                <time class="dashboard-overview-state" datetime={run().at}>
                  {upcomingTime(run().at, now(), locale())}
                </time>
              </li>
            )}
          </For>
        </ul>
      </Show>
    </>
  );
}
