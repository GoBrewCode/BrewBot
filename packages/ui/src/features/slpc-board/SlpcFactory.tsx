import type { SlpcChannelRole, SlpcListItem } from "@brewbot/contracts/ipc";
import { Badge, Button } from "@brewbot/ui";
import { AgentAvatar } from "@brewbot/ui/features/agents/AgentAvatar";
import { useText } from "@brewbot/ui/text";
import { For, Show } from "solid-js";
import { TONE_VARIANT } from "./SlpcItemList";
import { type SlpcBoardAgent, TYPE_KEY } from "./slpc-board-model";
import {
  botPreview,
  botRoleKey,
  canApproveAny,
  FACTORY_COLUMN_KEY,
  type FactoryBot,
  type FactoryColumn,
  type FactoryColumnView,
  factoryBots,
  factoryColumns,
  itemPercent,
  needsThePerson,
  pendingCount,
} from "./slpc-factory";

export interface SlpcFactoryProps {
  title: string;
  goal: string | null;
  rules: readonly string[];
  items: readonly SlpcListItem[];
  agents: readonly SlpcBoardAgent[];
  roles: readonly SlpcChannelRole[];
  busy?: boolean | undefined;
  onSelectItem: (id: number) => void;
  onApproveAll: () => void;
  onOpenBot: (agentId: string) => void;
}

/** One factory's main screen: left rail, five columns, approve-all, bot previews. */
export function SlpcFactory(props: SlpcFactoryProps) {
  const { t, format } = useText();
  const columns = (): readonly FactoryColumnView[] => factoryColumns(props.items);
  const bots = (): readonly FactoryBot[] => factoryBots(props.roles, props.items);
  const pending = (): number => pendingCount(props.items);
  const previews = (): { bot: FactoryBot; line: { title: string; state: "running" | "stopped" } | null }[] =>
    bots().map((bot) => ({
      bot,
      line: bot.workingOn[0] ? botPreview(bot.workingOn[0]) : null,
    }));

  const agentOf = (agentId: string | null) =>
    agentId === null ? undefined : props.agents.find((agent) => agent.id === agentId);

  const card = (item: SlpcListItem) => {
    const percent = itemPercent(item);
    const owner = agentOf(item.assigneeAgentId);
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
                <span>{found().name}</span>
              </span>
            )}
          </Show>
          <Show when={percent !== null}>
            <span class="slpc-factory-progress" aria-hidden="true">
              <span style={{ width: `${percent}%` }} />
            </span>
            <span class="slpc-factory-progress-text">
              {t("slpcBoard.children.done", {
                done: format.number(item.childDone),
                total: format.number(item.childTotal),
              })}
            </span>
          </Show>
          <Show when={item.interruptedTaskId != null || needsThePerson(item)}>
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
                    <Show when={agent} keyed fallback={<span>{bot().agentId}</span>}>
                      {(found) => (
                        <>
                          <AgentAvatar agent={found} class="slpc-avatar" motion="hover" />
                          <span class="slpc-factory-bot-name">{found.name}</span>
                        </>
                      )}
                    </Show>
                    <Show when={botRoleKey(bot().role)} keyed>
                      {(key) => <Badge variant="secondary">{t(key)}</Badge>}
                    </Show>
                    <span class="slpc-factory-bot-work" data-busy={bot().workingOn.length > 0 ? "" : undefined}>
                      {bot().workingOn.length > 0
                        ? t("slpcBoard.factory.bot.working", { count: bot().workingOn.length })
                        : t("slpcBoard.factory.bot.idle")}
                    </span>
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
      <footer class="slpc-factory-previews">
        <h3 class="slpc-factory-previews-title">{t("slpcBoard.factory.previews.label")}</h3>
        <For each={previews()}>
          {(entry) => (
            <Show when={entry.line} keyed fallback={null}>
              {(line) => (
                <Button variant="ghost" class="slpc-factory-preview" onClick={() => props.onOpenBot(entry.bot.agentId)}>
                  <span class="slpc-factory-preview-state" data-state={line.state}>
                    {line.state === "running"
                      ? t("slpcBoard.factory.preview.running")
                      : t("slpcBoard.factory.preview.stopped")}
                  </span>
                  <span class="slpc-factory-preview-title">{line.title}</span>
                </Button>
              )}
            </Show>
          )}
        </For>
      </footer>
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
