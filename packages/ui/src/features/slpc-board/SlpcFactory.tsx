import type { SlpcChannelRole, SlpcItemDetail, SlpcListItem } from "@brewbot/contracts/ipc";
import { Badge, Button, Progress } from "@brewbot/ui";
import { AgentAvatar } from "@brewbot/ui/features/agents/AgentAvatar";
import { useText } from "@brewbot/ui/text";
import { For, Show } from "solid-js";
import { useDuration } from "../conversation/RunGroup";
import { relativeTime } from "../dashboard/dashboard-time";
import { TONE_VARIANT } from "./SlpcItemList";
import { type SlpcBoardAgent, TYPE_KEY } from "./slpc-board-model";
import {
  ACTIVITY_EVENT_KEY,
  BOT_STATUS_KEY,
  botRoleKey,
  canApproveAny,
  FACTORY_COLUMN_KEY,
  type FactoryActivityLine,
  type FactoryBot,
  type FactoryBotStatus,
  type FactoryBotStatuses,
  type FactoryColumn,
  type FactoryColumnView,
  factoryActivity,
  factoryBots,
  factoryCardFacts,
  factoryColumns,
  itemPercent,
  needsThePerson,
  pendingCount,
  runningMs,
  STAGE_KEY,
} from "./slpc-factory";

export interface SlpcFactoryProps {
  title: string;
  goal: string | null;
  rules: readonly string[];
  items: readonly SlpcListItem[];
  details?: ReadonlyMap<number, SlpcItemDetail> | undefined;
  agents: readonly SlpcBoardAgent[];
  roles: readonly SlpcChannelRole[];
  memberIds?: readonly string[] | undefined;
  botStatuses?: FactoryBotStatuses | undefined;
  now: number;
  busy?: boolean | undefined;
  onSelectItem: (id: number) => void;
  onApproveAll: () => void;
  onOpenBot: (agentId: string) => void;
}

const NO_DETAILS: ReadonlyMap<number, SlpcItemDetail> = new Map();

export function SlpcFactory(props: SlpcFactoryProps) {
  const { t, format } = useText();
  const duration = useDuration();
  const details = () => props.details ?? NO_DETAILS;
  const statuses = () => props.botStatuses ?? {};
  const columns = (): readonly FactoryColumnView[] => factoryColumns(props.items, statuses());
  const bots = (): readonly FactoryBot[] => factoryBots(props.roles, props.items, props.memberIds, statuses());
  const activity = (): readonly FactoryActivityLine[] => factoryActivity(bots(), props.items, details());
  const pending = (): number => pendingCount(props.items);

  const agentOf = (agentId: string | null) =>
    agentId === null ? undefined : props.agents.find((agent) => agent.id === agentId);

  const card = (item: SlpcListItem) => {
    const facts = () => factoryCardFacts(item, details().get(item.id));
    const percent = () => itemPercent(item, facts());
    const running = () => runningMs(item, facts(), props.now);
    const owner = agentOf(item.assigneeAgentId);
    const stage = () => facts().stage;
    return (
      <li class="slpc-factory-card">
        <Button variant="ghost" class="slpc-factory-card-main" onClick={() => props.onSelectItem(item.id)}>
          <span class="slpc-factory-card-top">
            <span class="slpc-item-id">#{format.number(item.id)}</span>
            <span class="slpc-item-type">{t(TYPE_KEY[item.type])}</span>
          </span>
          <span class="slpc-card-title">{item.title}</span>
          <Show when={owner}>
            {(found) => (
              <span class="slpc-factory-card-bot">
                <AgentAvatar agent={found()} class="slpc-avatar" motion="hover" />
                <span class="slpc-factory-bot-name">{found().name}</span>
              </span>
            )}
          </Show>
          <span class="slpc-factory-card-facts">
            <Show when={stage()} keyed>
              {(current) => <span>{t("slpcBoard.factory.card.step", { step: t(STAGE_KEY[current]) })}</span>}
            </Show>
            <Show when={running()} keyed>
              {(ms) => <span>{t("slpcBoard.factory.card.running", { time: duration(ms) })}</span>}
            </Show>
            <span>{t("slpcBoard.review.round", { round: facts().round, maxRounds: facts().maxRounds })}</span>
            <Show when={facts().tokens} keyed>
              {(tokens) => <span>{t("slpcBoard.factory.card.tokens", { tokens: format.compact(tokens) })}</span>}
            </Show>
          </span>
          <Progress
            class="slpc-factory-progress"
            value={percent()}
            aria-label={t("slpcBoard.factory.card.progress", { percent: format.number(percent()) })}
          />
          <Show when={item.childTotal > 0}>
            <span class="slpc-factory-progress-text">
              {t("slpcBoard.children.done", {
                done: format.number(item.childDone),
                total: format.number(item.childTotal),
              })}
            </span>
          </Show>
          <Show when={needsThePerson(item, statuses())}>
            <Badge variant="warning-light">{t("slpcBoard.factory.card.waiting")}</Badge>
          </Show>
        </Button>
      </li>
    );
  };

  return (
    <div class="slpc-factory">
      <aside class="slpc-factory-side" aria-label={t("slpcBoard.factory.side.label")}>
        <section class="slpc-factory-side-group">
          <h3>{t("slpcBoard.factory.side.goal")}</h3>
          <p>{props.goal ?? t("slpcBoard.factory.side.goalNone")}</p>
        </section>
        <section class="slpc-factory-side-group">
          <h3>{t("slpcBoard.factory.side.rules")}</h3>
          <Show when={props.rules.length > 0} fallback={<p>{t("slpcBoard.factory.side.rulesNone")}</p>}>
            <ul>
              <For each={props.rules}>{(rule) => <li>{rule}</li>}</For>
            </ul>
          </Show>
        </section>
        <section class="slpc-factory-side-group">
          <h3>{t("slpcBoard.factory.side.bots")}</h3>
          <ul class="slpc-factory-bot-list">
            <For each={bots()} keyed={(bot) => bot.agentId}>
              {(bot) => {
                const agent = agentOf(bot().agentId);
                return (
                  <li class="slpc-factory-bot">
                    <span class="slpc-factory-bot-head">
                      <Show when={agent} keyed fallback={<span class="slpc-factory-bot-name">{bot().agentId}</span>}>
                        {(found) => (
                          <>
                            <AgentAvatar agent={found} class="slpc-avatar" motion="hover" />
                            <span class="slpc-factory-bot-name">{found.name}</span>
                          </>
                        )}
                      </Show>
                      <Show
                        when={botRoleKey(bot().role)}
                        keyed
                        fallback={<Badge variant="warning-light">{t("slpcBoard.factory.bot.noRole")}</Badge>}
                      >
                        {(key) => <Badge variant="secondary">{t(key)}</Badge>}
                      </Show>
                      <Badge variant={STATUS_TONE[bot().status]}>{t(BOT_STATUS_KEY[bot().status])}</Badge>
                    </span>
                    <Show
                      when={bot().workingOn.length > 0}
                      fallback={<span class="slpc-factory-bot-work">{t("slpcBoard.factory.bot.idle")}</span>}
                    >
                      <ul class="slpc-factory-bot-items">
                        <For each={bot().workingOn}>
                          {(item) => (
                            <li class="slpc-factory-bot-work" data-busy="">
                              {t("slpcBoard.factory.bot.item", { id: format.number(item.id), title: item.title })}
                            </li>
                          )}
                        </For>
                      </ul>
                    </Show>
                    <Show when={bot().waitingForPerson}>
                      <Badge variant="warning-light">{t("slpcBoard.factory.bot.needsYou")}</Badge>
                    </Show>
                  </li>
                );
              }}
            </For>
          </ul>
        </section>
      </aside>
      <div class="slpc-factory-board">
        <header class="slpc-factory-head">
          <h2>{props.title}</h2>
          <Show
            when={canApproveAny(props.items)}
            fallback={<p class="slpc-muted">{t("slpcBoard.factory.approveNone")}</p>}
          >
            <Button size="sm" disabled={props.busy === true} onClick={() => props.onApproveAll()}>
              {t("slpcBoard.factory.approveAll", { count: format.number(pending()) })}
            </Button>
          </Show>
        </header>
        <div class="slpc-factory-columns">
          <For each={columns()} keyed={(entry) => entry.column}>
            {(entry) => (
              <section class="slpc-factory-column" data-factory-column={entry().column}>
                <header class="slpc-column-header">
                  <Badge variant={FACTORY_TONE[entry().column]}>{t(FACTORY_COLUMN_KEY[entry().column])}</Badge>
                  <span class="slpc-count-number">{format.number(entry().items.length)}</span>
                </header>
                <ul class="slpc-factory-cards">
                  <For each={entry().items}>{(item) => card(item)}</For>
                </ul>
                <Show when={entry().items.length === 0}>
                  <p class="slpc-muted">{t("slpcBoard.board.empty")}</p>
                </Show>
              </section>
            )}
          </For>
        </div>
      </div>
      <section class="slpc-factory-activity" aria-label={t("slpcBoard.factory.activity.label")}>
        <h3 class="slpc-factory-activity-title">{t("slpcBoard.factory.activity.label")}</h3>
        <Show when={activity().length > 0} fallback={<p class="slpc-muted">{t("slpcBoard.factory.activity.none")}</p>}>
          <ul class="slpc-factory-activity-list">
            <For each={activity()} keyed={(line) => line.agentId}>
              {(line) => (
                <li>
                  <Button
                    variant="ghost"
                    class="slpc-factory-activity-line"
                    onClick={() => props.onOpenBot(line().agentId)}
                  >
                    <span class="slpc-factory-activity-who">{agentOf(line().agentId)?.name ?? line().agentId}</span>
                    <span class="slpc-factory-activity-what">
                      {t("slpcBoard.factory.activity.line", {
                        event: t(ACTIVITY_EVENT_KEY[line().event]),
                        id: format.number(line().itemId),
                        title: line().itemTitle,
                      })}
                    </span>
                    <Show when={line().text !== ""}>
                      <span class="slpc-factory-activity-text">{line().text}</span>
                    </Show>
                    <span class="slpc-factory-activity-time">
                      {relativeTime(line().at, props.now, format.locale) ?? ""}
                    </span>
                  </Button>
                </li>
              )}
            </For>
          </ul>
        </Show>
      </section>
    </div>
  );
}

const FACTORY_TONE: Record<FactoryColumn, (typeof TONE_VARIANT)[keyof typeof TONE_VARIANT]> = {
  todo: TONE_VARIANT.neutral,
  doing: TONE_VARIANT.info,
  checking: TONE_VARIANT.primary,
  needsYou: TONE_VARIANT.warning,
  done: TONE_VARIANT.success,
};

const STATUS_TONE: Record<FactoryBotStatus, (typeof TONE_VARIANT)[keyof typeof TONE_VARIANT]> = {
  working: TONE_VARIANT.info,
  idle: TONE_VARIANT.neutral,
  waiting: TONE_VARIANT.warning,
  limited: TONE_VARIANT.danger,
};
