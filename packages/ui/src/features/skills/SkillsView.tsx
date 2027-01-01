import type { InstalledSkill } from "@brewbot/contracts/ipc";
import { isRemovableSkill } from "@brewbot/contracts/ipc";
import {
  Alert,
  ArrowLeft,
  Button,
  Checkbox,
  Input,
  Plus,
  RefreshCw,
  Search,
  Spinner,
  Switch,
  Text,
  Trash2,
  X,
} from "@brewbot/ui";
import { AgentAvatar } from "@brewbot/ui/features/agents/AgentAvatar";
import { useText } from "@brewbot/ui/text";
import { createMemo, createSignal, For, Show } from "solid-js";
import { SkillMark } from "../marketplace/MarketplaceParts";
import { UnusedLibrarySkills } from "../marketplace/MarketplaceSkillLibrary";
import type { MarketplaceAgent } from "../marketplace/marketplace-model";
import { canSwitch, isOn, useSkillWords } from "../marketplace/marketplace-skill-state";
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
  onBack: () => void;
  onAdd: (botId: string | null) => void;
}

function BotRail(props: { model: SkillsModel; botId: string | null; onPick: (botId: string | null) => void }) {
  const { t, format } = useText();
  const count = (agent: MarketplaceAgent) => botSkills(props.model, agent.id).length;
  const total = () => props.model.agents().reduce((sum, agent) => sum + count(agent), 0);
  return (
    <nav class="skills-rail" aria-label={t("skills.rail.label")}>
      <Button
        variant="ghost"
        size="sm"
        class="skills-rail-item"
        aria-current={props.botId === null ? "page" : undefined}
        onClick={() => props.onPick(null)}
      >
        <span class="skills-rail-name">{t("skills.rail.all")}</span>
        <span class="skills-rail-count">{format.number(total())}</span>
      </Button>
      <For each={props.model.agents()} keyed={(agent) => agent.id}>
        {(agent) => (
          <Button
            variant="ghost"
            size="sm"
            class="skills-rail-item"
            aria-current={props.botId === agent().id ? "page" : undefined}
            onClick={() => props.onPick(agent().id)}
          >
            <span class="skills-rail-avatar" aria-hidden="true">
              <AgentAvatar agent={agent()} motion="idle" />
            </span>
            <span class="skills-rail-name">{agent().name || "--"}</span>
            <span class="skills-rail-count">{format.number(count(agent()))}</span>
          </Button>
        )}
      </For>
    </nav>
  );
}

function BotSkillRow(props: { model: SkillsModel; botId: string; skill: InstalledSkill }) {
  const { t } = useText();
  const words = useSkillWords(() => props.model);
  const bot = () => props.model.agents().find((agent) => agent.id === props.botId);
  const botName = () => bot()?.name || "--";
  const builtIn = () => !isRemovableSkill(props.skill);
  return (
    <li class="skills-row">
      <SkillMark skill={{ iconUrl: null }} size="md" />
      <span class="skills-row-copy">
        <span class="skills-row-name">
          {props.skill.name || "--"}
          <Show when={words.plainState(props.skill)}>{(state) => <span class="skills-row-state">{state()}</span>}</Show>
        </span>
        <span class="skills-row-line">{props.skill.description || words.restingLine(props.skill) || "--"}</span>
      </span>
      <span class="skills-row-actions">
        <Show when={builtIn()}>
          <span class="skills-row-tag">{t("skills.bot.builtIn")}</span>
        </Show>
        <Switch
          aria-label={t("skills.bot.toggle", { skill: props.skill.name, bot: botName() })}
          checked={isOn(props.skill)}
          disabled={!canSwitch(props.skill) || props.model.skillBusy(props.skill.skillId)}
          onChange={(on: boolean) => void props.model.setSkillEnabled(props.botId, props.skill.skillId, on)}
        />
        <Show when={!builtIn()}>
          <Button
            type="button"
            size="sm"
            variant="destructive-ghost"
            disabled={props.model.skillBusy(props.skill.skillId)}
            aria-label={t("skills.bot.removeLabel", { skill: props.skill.name, bot: botName() })}
            onClick={() =>
              void props.model.changeSkill(
                { id: props.skill.skillId, name: props.skill.name },
                { add: [], remove: [props.botId] },
              )
            }
          >
            <Trash2 aria-hidden="true" />
            {t("skills.bot.remove")}
          </Button>
        </Show>
      </span>
    </li>
  );
}

function BotPanel(props: { model: SkillsModel; botId: string; rows: readonly InstalledSkill[]; onAdd: () => void }) {
  const { t } = useText();
  const bot = () => props.model.agents().find((agent) => agent.id === props.botId);
  return (
    <section class="skills-panel-body" aria-label={t("skills.bot.title", { name: bot()?.name || "--" })}>
      <Show
        when={props.rows.length > 0}
        fallback={
          <div class="skills-state">
            <Text as="p" tone="muted">
              {t("skills.bot.empty", { name: bot()?.name || "--" })}
            </Text>
            <Button type="button" variant="outline" onClick={props.onAdd}>
              <Plus aria-hidden="true" />
              {t("skills.page.add")}
            </Button>
          </div>
        }
      >
        <ul class="skills-list">
          <For each={props.rows} keyed={(skill) => skill.skillId}>
            {(skill) => <BotSkillRow model={props.model} botId={props.botId} skill={skill()} />}
          </For>
        </ul>
        <div class="skills-panel-foot">
          <Button type="button" variant="outline" onClick={props.onAdd}>
            <Plus aria-hidden="true" />
            {t("skills.page.add")}
          </Button>
        </div>
      </Show>
    </section>
  );
}

function HolderToggles(props: { model: SkillsModel; row: SkillRow }) {
  const { t } = useText();
  const held = (agent: MarketplaceAgent) => props.row.holders.some((holder) => holder.id === agent.id);
  const change = (agent: MarketplaceAgent, on: boolean) =>
    void props.model.changeSkill(
      { id: props.row.skill.skillId, name: props.row.skill.name },
      on ? { add: [agent.id], remove: [] } : { add: [], remove: [agent.id] },
    );
  return (
    <div class="skills-holders">
      <Text as="p" variant="label-sm" tone="muted">
        {t("skills.all.holders", { count: props.row.holders.length })}
      </Text>
      <ul class="skills-holder-list">
        <For each={props.model.agents()} keyed={(agent) => agent.id}>
          {(agent) => (
            <li>
              <span class="skills-holder">
                <Checkbox
                  aria-label={t("skills.all.holdOn", { skill: props.row.skill.name, bot: agent().name || "--" })}
                  checked={held(agent())}
                  disabled={props.model.skillBusy(props.row.skill.skillId)}
                  onChange={(event) => change(agent(), event.currentTarget.checked)}
                />
                <span class="skills-holder-avatar" aria-hidden="true">
                  <AgentAvatar agent={agent()} motion="idle" />
                </span>
                <span>{agent().name || "--"}</span>
              </span>
            </li>
          )}
        </For>
      </ul>
    </div>
  );
}

function AllPanel(props: { model: SkillsModel; rows: readonly SkillRow[]; query: string; onAdd: () => void }) {
  const { t } = useText();
  const words = useSkillWords(() => props.model);
  const shown = createMemo(() => props.rows.filter((row) => matchesSkill(row.skill, props.query)));
  return (
    <section class="skills-panel-body" aria-label={t("skills.all.title")}>
      <Text as="p" tone="muted">
        {t("skills.all.hint")}
      </Text>
      <Show
        when={shown().length > 0}
        fallback={
          <Text as="p" tone="muted">
            {t("skills.state.noMatch")}
          </Text>
        }
      >
        <ul class="skills-list">
          <For each={shown()} keyed={(row) => row.skill.skillId}>
            {(row) => (
              <li class="skills-row skills-row-all">
                <SkillMark skill={{ iconUrl: null }} size="md" />
                <span class="skills-row-copy">
                  <span class="skills-row-name">{row().skill.name || "--"}</span>
                  <span class="skills-row-line">
                    {row().skill.description || words.restingLine(row().skill) || "--"}
                  </span>
                </span>
                <HolderToggles model={props.model} row={row()} />
              </li>
            )}
          </For>
        </ul>
      </Show>
      <UnusedLibrarySkills model={props.model} query={props.query} />
      <div class="skills-panel-foot">
        <Button type="button" variant="outline" onClick={props.onAdd}>
          <Plus aria-hidden="true" />
          {t("skills.page.add")}
        </Button>
      </div>
    </section>
  );
}

export function SkillsView(props: SkillsViewProps) {
  const { t } = useText();
  const [query, setQuery] = createSignal("");
  const loading = () =>
    props.model.agents().some((agent) => {
      const read = props.model.skillRead(agent.id);
      return read === "loading" || read === "idle";
    });
  const failed = () => props.model.agents().some((agent) => props.model.skillRead(agent.id) === "failed");
  const bot = () => props.model.agents().find((agent) => agent.id === props.botId);
  const botRows = createMemo(() => filterSkills(botSkills(props.model, props.botId ?? ""), query()));
  const all = createMemo(() => allSkillRows(props.model));
  return (
    <section class="skills-page" aria-labelledby="skills-page-title">
      <header class="skills-head">
        <Button type="button" variant="ghost" size="sm" onClick={props.onBack}>
          <ArrowLeft aria-hidden="true" />
          {t("skills.page.back")}
        </Button>
        <h1 class="skills-title" id="skills-page-title">
          {t("skills.page.title")}
        </h1>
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
      </header>
      <Show when={props.model.error()}>
        {(message) => (
          <Alert tone="danger" class="skills-alert">
            <span>{message() || t("skills.page.error")}</span>
            <IconDismiss onDismiss={() => props.model.clearError()} label={t("skills.page.dismiss")} />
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
      <div class="skills-body">
        <BotRail model={props.model} botId={props.botId} onPick={props.onBotChange} />
        <div class="skills-panel">
          <Show
            when={props.model.agents().length > 0}
            fallback={
              <Text as="p" tone="muted">
                {t("skills.state.noBots")}
              </Text>
            }
          >
            <Show when={!loading()} fallback={<LoadingState />}>
              <Show when={!failed()} fallback={<ErrorState onRetry={() => props.model.readSkills()} />}>
                <Show
                  when={props.botId === null || bot()}
                  fallback={
                    <Text as="p" tone="muted">
                      {t("skills.state.noBots")}
                    </Text>
                  }
                >
                  <Show
                    when={props.botId !== null}
                    fallback={
                      <AllPanel model={props.model} rows={all()} query={query()} onAdd={() => props.onAdd(null)} />
                    }
                  >
                    <Show
                      when={botRows().length > 0 || query() === ""}
                      fallback={
                        <Text as="p" tone="muted">
                          {t("skills.state.noMatch")}
                        </Text>
                      }
                    >
                      <BotPanel
                        model={props.model}
                        botId={props.botId ?? ""}
                        rows={botRows()}
                        onAdd={() => props.onAdd(props.botId)}
                      />
                    </Show>
                  </Show>
                </Show>
              </Show>
            </Show>
          </Show>
        </div>
      </div>
    </section>
  );
}

function IconDismiss(props: { onDismiss: () => void; label: string }) {
  return (
    <Button type="button" variant="ghost" size="sm" aria-label={props.label} onClick={props.onDismiss}>
      <X aria-hidden="true" />
    </Button>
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
