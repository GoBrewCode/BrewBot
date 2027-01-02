import type { InstalledSkill } from "@brewbot/contracts/ipc";
import { isRemovableSkill } from "@brewbot/contracts/ipc";
import {
  Alert,
  Button,
  Card,
  Check,
  DropdownMenu,
  IconButton,
  Input,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Spinner,
  Text,
  Switch as Toggle,
  Trash2,
  X,
} from "@brewbot/ui";
import { AgentAvatar } from "@brewbot/ui/features/agents/AgentAvatar";
import { AgentToon } from "@brewbot/ui/features/agents/AgentToon";
import { useText } from "@brewbot/ui/text";
import type { JSX } from "@solidjs/web";
import { createMemo, createSignal, For, Match, Show, Switch } from "solid-js";
import { UnusedLibrarySkills } from "../marketplace/MarketplaceSkillLibrary";
import type { MarketplaceAgent } from "../marketplace/marketplace-model";
import { canSwitch, isOn, useSkillWords } from "../marketplace/marketplace-skill-state";
import { PageMenuGroup, PageMenuItem, PageShell } from "../window/PageShell";
import {
  allSkillRows,
  botSkills,
  filterSkills,
  matchesSkill,
  type SkillRow,
  type SkillsModel,
} from "./skills-view-model";

export interface SkillsViewProps {
  model: SkillsModel;
  botId: string | null;
  onBotChange: (botId: string | null) => void;
  onAdd: (botId: string | null) => void;
}

const MAX_SHOWN_HOLDERS = 3;

function letterOf(name: string): string {
  return [...name.trim()][0]?.toUpperCase() ?? "--";
}

function SkillsMenu(props: { model: SkillsModel; botId: string | null; onPick: (botId: string | null) => void }) {
  const { t, format } = useText();
  const count = (agent: MarketplaceAgent) => botSkills(props.model, agent.id).length;
  return (
    <>
      <PageMenuGroup>
        <PageMenuItem
          label={t("skills.rail.all")}
          lead={<Sparkles aria-hidden="true" />}
          count={format.number(allSkillRows(props.model).length)}
          current={props.botId === null}
          onSelect={() => props.onPick(null)}
        />
      </PageMenuGroup>
      <PageMenuGroup label={t("skills.rail.bots")}>
        <For each={props.model.agents()} keyed={(agent) => agent.id}>
          {(agent) => (
            <PageMenuItem
              label={agent().name || "--"}
              lead={
                <span class="skills-bot-lead">
                  <AgentAvatar agent={agent()} motion="idle" />
                </span>
              }
              count={format.number(count(agent()))}
              current={props.botId === agent().id}
              onSelect={() => props.onPick(agent().id)}
            />
          )}
        </For>
      </PageMenuGroup>
    </>
  );
}

function SkillCard(props: { model: SkillsModel; row: SkillRow }) {
  const { t } = useText();
  const words = useSkillWords(() => props.model);
  const busy = () => props.model.skillBusy(props.row.skill.skillId);
  const held = (agent: MarketplaceAgent) => props.row.holders.some((holder) => holder.id === agent.id);
  const change = (agent: MarketplaceAgent, on: boolean) =>
    void props.model.changeSkill(
      { id: props.row.skill.skillId, name: props.row.skill.name },
      on ? { add: [agent.id], remove: [] } : { add: [], remove: [agent.id] },
    );
  const more = () => props.row.holders.length - MAX_SHOWN_HOLDERS;
  return (
    <li class="skills-card">
      <div class="skills-card-top">
        <span class="skills-tile" aria-hidden="true">
          {letterOf(props.row.skill.name)}
        </span>
        <div class="skills-card-copy">
          <h3 class="skills-card-name">{props.row.skill.name || "--"}</h3>
          <p class="skills-card-line">{props.row.skill.description || words.restingLine(props.row.skill) || "--"}</p>
        </div>
      </div>
      <div class="skills-card-foot">
        <Show
          when={props.row.holders.length > 0}
          fallback={<span class="skills-card-none">{t("skills.card.none")}</span>}
        >
          <ul class="skills-pills">
            <For each={props.row.holders.slice(0, MAX_SHOWN_HOLDERS)} keyed={(agent) => agent.id}>
              {(agent) => (
                <li class="skills-pill">
                  <span class="skills-pill-lead" aria-hidden="true">
                    <AgentAvatar agent={agent()} motion="idle" />
                  </span>
                  <span class="skills-pill-name">{agent().name || "--"}</span>
                </li>
              )}
            </For>
            <Show when={more() > 0}>
              <li class="skills-pill">{t("skills.card.moreBots", { count: more() })}</li>
            </Show>
          </ul>
        </Show>
        <DropdownMenu.Root placement="bottom-end" gutter={6}>
          <DropdownMenu.Trigger as={Button} size="sm" variant="outline" disabled={busy()}>
            {t("skills.card.choose")}
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content class="agent-context-menu skills-bot-menu" aria-label={t("skills.card.choose")}>
              <For each={props.model.agents()} keyed={(agent) => agent.id}>
                {(agent) => (
                  <DropdownMenu.CheckboxItem
                    closeOnSelect={false}
                    checked={held(agent())}
                    disabled={busy()}
                    aria-label={t("skills.all.holdOn", {
                      skill: props.row.skill.name,
                      bot: agent().name || "--",
                    })}
                    onChange={(on: boolean) => change(agent(), on)}
                  >
                    <span class="skills-pill-lead" aria-hidden="true">
                      <AgentAvatar agent={agent()} motion="idle" />
                    </span>
                    <span class="skills-menu-name">{agent().name || "--"}</span>
                    <Show when={held(agent())}>
                      <Check class="skills-menu-check" aria-hidden="true" />
                    </Show>
                  </DropdownMenu.CheckboxItem>
                )}
              </For>
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
      </div>
    </li>
  );
}

function BotSkillRow(props: { model: SkillsModel; botId: string; skill: InstalledSkill }) {
  const { t } = useText();
  const words = useSkillWords(() => props.model);
  const botName = () => props.model.agents().find((agent) => agent.id === props.botId)?.name || "--";
  const busy = () => props.model.skillBusy(props.skill.skillId);
  const state = () => words.plainState({ ...props.skill, enabled: true });
  return (
    <li class="skills-bot-row">
      <span class="skills-tile skills-tile-sm" aria-hidden="true">
        {letterOf(props.skill.name)}
      </span>
      <span class="skills-bot-copy">
        <span class="skills-bot-name">
          {props.skill.name || "--"}
          <Show when={state()}>{(text) => <span class="skills-bot-state">{text()}</span>}</Show>
        </span>
        <span class="skills-bot-line">{props.skill.description || words.restingLine(props.skill) || "--"}</span>
      </span>
      <Toggle
        aria-label={t("skills.bot.toggle", { skill: props.skill.name, bot: botName() })}
        checked={isOn(props.skill)}
        disabled={!canSwitch(props.skill) || busy()}
        onChange={(on: boolean) => void props.model.setSkillEnabled(props.botId, props.skill.skillId, on)}
      />
      <Show when={isRemovableSkill(props.skill)}>
        <IconButton
          label={t("skills.bot.removeLabel", { skill: props.skill.name, bot: botName() })}
          variant="ghost"
          disabled={busy()}
          onClick={() =>
            void props.model.changeSkill(
              { id: props.skill.skillId, name: props.skill.name },
              { add: [], remove: [props.botId] },
            )
          }
        >
          <Trash2 aria-hidden="true" />
        </IconButton>
      </Show>
    </li>
  );
}

function SkillGroup(props: { title: string; children: JSX.Element }) {
  return (
    <section class="skills-group" aria-label={props.title}>
      <h3 class="skills-group-title">{props.title}</h3>
      <Card class="skills-group-card">
        <ul class="skills-bot-list">{props.children}</ul>
      </Card>
    </section>
  );
}

function BotView(props: { model: SkillsModel; botId: string; rows: readonly InstalledSkill[]; onAdd: () => void }) {
  const { t, format } = useText();
  const bot = () => props.model.agents().find((agent) => agent.id === props.botId);
  const name = () => bot()?.name || "--";
  const all = () => botSkills(props.model, props.botId);
  const added = () => props.rows.filter((skill) => isRemovableSkill(skill));
  const builtIn = () => props.rows.filter((skill) => !isRemovableSkill(skill));
  return (
    <section class="skills-bot" aria-label={t("skills.bot.title", { name: name() })}>
      <Card class="skills-bot-head">
        <span class="skills-bot-toon">
          <AgentToon agent={bot()} seed={props.botId} size="md" />
        </span>
        <div class="skills-bot-head-copy">
          <h2 class="skills-bot-title">{name()}</h2>
          <p class="skills-bot-summary">
            {t("skills.bot.summary", {
              count: all().length,
              on: format.number(all().filter((skill) => isOn(skill)).length),
            })}
          </p>
        </div>
      </Card>
      <Show
        when={all().length > 0}
        fallback={
          <div class="skills-state">
            <Text as="p" tone="muted">
              {t("skills.bot.empty", { name: name() })}
            </Text>
            <Button type="button" variant="outline" onClick={props.onAdd}>
              <Plus aria-hidden="true" />
              {t("skills.page.add")}
            </Button>
          </div>
        }
      >
        <Show when={props.rows.length > 0} fallback={<NoMatch />}>
          <Show when={added().length > 0}>
            <SkillGroup title={t("skills.bot.added")}>
              <For each={added()} keyed={(skill) => skill.skillId}>
                {(skill) => <BotSkillRow model={props.model} botId={props.botId} skill={skill()} />}
              </For>
            </SkillGroup>
          </Show>
          <Show when={builtIn().length > 0}>
            <SkillGroup title={t("skills.bot.builtIn")}>
              <For each={builtIn()} keyed={(skill) => skill.skillId}>
                {(skill) => <BotSkillRow model={props.model} botId={props.botId} skill={skill()} />}
              </For>
            </SkillGroup>
          </Show>
        </Show>
      </Show>
    </section>
  );
}

function NoMatch() {
  const { t } = useText();
  return (
    <div class="skills-state">
      <Text as="p" tone="muted">
        {t("skills.state.noMatch")}
      </Text>
    </div>
  );
}

function AllView(props: { model: SkillsModel; rows: readonly SkillRow[]; query: string }) {
  const { t } = useText();
  const shown = createMemo(() => props.rows.filter((row) => matchesSkill(row.skill, props.query)));
  return (
    <section class="skills-all" aria-label={t("skills.all.title")}>
      <Show
        when={props.rows.length > 0 || props.query !== ""}
        fallback={
          <div class="skills-state">
            <Text as="p" tone="muted">
              {t("skills.state.emptyAll")}
            </Text>
          </div>
        }
      >
        <Show when={shown().length > 0} fallback={<NoMatch />}>
          <Text as="p" tone="muted" variant="label-sm">
            {t("skills.all.hint")}
          </Text>
          <ul class="skills-grid">
            <For each={shown()} keyed={(row) => row.skill.skillId}>
              {(row) => <SkillCard model={props.model} row={row()} />}
            </For>
          </ul>
        </Show>
      </Show>
      <div class="skills-library">
        <UnusedLibrarySkills model={props.model} query={props.query} />
      </div>
    </section>
  );
}

function LoadingState() {
  const { t } = useText();
  return (
    <div class="skills-state" role="status">
      <Spinner label={t("skills.state.loading")} />
    </div>
  );
}

function ErrorState(props: { onRetry: () => void }) {
  const { t } = useText();
  return (
    <div class="skills-state">
      <Text as="p" tone="muted">
        {t("skills.state.error")}
      </Text>
      <Button type="button" variant="outline" onClick={props.onRetry}>
        <RefreshCw aria-hidden="true" />
        {t("skills.state.retry")}
      </Button>
    </div>
  );
}

export function SkillsView(props: SkillsViewProps) {
  const { t } = useText();
  const [query, setQuery] = createSignal("");
  const loaded = createMemo<boolean>(
    (before) =>
      before === true ||
      (props.model.agents().length > 0 &&
        props.model.agents().every((agent) => {
          const read = props.model.skillRead(agent.id);
          return read !== "loading" && read !== "idle";
        })),
  );
  const failed = () => props.model.agents().some((agent) => props.model.skillRead(agent.id) === "failed");
  const bot = () => props.model.agents().find((agent) => agent.id === props.botId);
  const botRows = createMemo(() => filterSkills(botSkills(props.model, props.botId ?? ""), query()));
  const all = createMemo(() => allSkillRows(props.model));
  return (
    <PageShell
      titleId="skills-page-title"
      title={t("skills.page.title")}
      menuLabel={t("skills.rail.label")}
      menu={<SkillsMenu model={props.model} botId={props.botId} onPick={props.onBotChange} />}
      actions={
        <>
          <label class="search-field skills-search">
            <Search aria-hidden="true" />
            <Input
              type="search"
              aria-label={t("skills.page.search")}
              placeholder={t("skills.page.search")}
              value={query()}
              onInput={(event) => setQuery(event.currentTarget.value)}
            />
          </label>
          <Button type="button" variant="default" onClick={() => props.onAdd(props.botId)}>
            <Plus aria-hidden="true" />
            {t("skills.page.add")}
          </Button>
        </>
      }
      notices={
        <>
          <Show when={props.model.error()}>
            {(message) => (
              <Alert tone="danger" class="skills-alert">
                <span>{message() || t("skills.page.error")}</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label={t("skills.page.dismiss")}
                  onClick={() => props.model.clearError()}
                >
                  <X aria-hidden="true" />
                </Button>
              </Alert>
            )}
          </Show>
          <Show when={props.model.notice()}>
            {(notice) => (
              <Text as="p" variant="label-sm" role="status" class="skills-notice">
                {notice()}
              </Text>
            )}
          </Show>
        </>
      }
    >
      <Switch>
        <Match when={props.model.agents().length === 0 || (props.botId !== null && !bot())}>
          <State text={t("skills.state.noBots")} />
        </Match>
        <Match when={!loaded()}>
          <LoadingState />
        </Match>
        <Match when={failed()}>
          <ErrorState onRetry={() => props.model.readSkills()} />
        </Match>
        <Match when={props.botId}>
          {(botId) => (
            <BotView model={props.model} botId={botId()} rows={botRows()} onAdd={() => props.onAdd(botId())} />
          )}
        </Match>
        <Match when={true}>
          <AllView model={props.model} rows={all()} query={query()} />
        </Match>
      </Switch>
    </PageShell>
  );
}

function State(props: { text: string }) {
  return (
    <div class="skills-state">
      <Text as="p" tone="muted">
        {props.text}
      </Text>
    </div>
  );
}
