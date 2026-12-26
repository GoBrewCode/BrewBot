import type { SlpcListItem, SlpcWorkItem } from "@brewbot/contracts/ipc";
import { Badge, Button, ChevronLeft, ChevronRight, IconButton, TriangleAlert, UserRound } from "@brewbot/ui";
import { AgentAvatar } from "@brewbot/ui/features/agents/AgentAvatar";
import { useText } from "@brewbot/ui/text";
import { For, Show } from "solid-js";
import { SlpcItemMenu } from "./SlpcItemMenu";
import {
  awaitsApproval,
  hasNextPage,
  itemsByChannel,
  needsAttention,
  pageCount,
  SLPC_PAGE_SIZE,
  SLPC_SECTIONS,
  type SlpcBoardAgent,
  type SlpcGroupChoice,
  type SlpcSection,
  type SlpcTone,
  STATE_KEY,
  sectionOf,
  stateTone,
  TYPE_KEY,
} from "./slpc-board-model";

export type BadgeVariant =
  | "secondary"
  | "primary-light"
  | "info-light"
  | "warning-light"
  | "success-light"
  | "destructive-light";

export const TONE_VARIANT = {
  neutral: "secondary",
  primary: "primary-light",
  info: "info-light",
  warning: "warning-light",
  success: "success-light",
  danger: "destructive-light",
} as const satisfies Record<SlpcTone, BadgeVariant>;

export function Owner(props: { item: SlpcWorkItem; agents: readonly SlpcBoardAgent[] }) {
  const { t } = useText();
  const agent = () => props.agents.find((candidate) => candidate.id === props.item.assigneeAgentId);
  return (
    <span class="slpc-owner">
      <Show
        when={agent()}
        keyed
        fallback={
          <>
            <UserRound class="slpc-owner-icon" aria-hidden="true" />
            <span>{props.item.assigneeLabel ?? t("slpcBoard.owner.none")}</span>
          </>
        }
      >
        {(found) => (
          <>
            <AgentAvatar agent={found} class="slpc-avatar" motion="hover" />
            <span>{found.name}</span>
          </>
        )}
      </Show>
    </span>
  );
}

export function ItemProgress(props: { item: SlpcListItem }) {
  const { t, format } = useText();
  return (
    <Show when={props.item.childTotal > 0}>
      <span class="slpc-item-progress">
        {t("slpcBoard.children.done", {
          done: format.number(props.item.childDone),
          total: format.number(props.item.childTotal),
        })}
      </span>
    </Show>
  );
}

export function ItemFlags(props: { item: SlpcListItem }) {
  const { t } = useText();
  return (
    <>
      <Show when={props.item.interruptedTaskId}>
        <Badge class="slpc-item-interrupted" variant="warning-light">
          {t("slpcBoard.interrupted.label")}
        </Badge>
      </Show>
      <Show when={needsAttention(props.item)}>
        <span class="slpc-item-attention">
          <TriangleAlert aria-hidden="true" />
          {props.item.taskOutcome === "failed" ? t("slpcBoard.attention.failed") : t("slpcBoard.attention.cancelled")}
        </span>
      </Show>
      <Show when={awaitsApproval(props.item)}>
        <Badge class="slpc-item-approval" variant="warning-light">
          {t("slpcBoard.approval.waiting")}
        </Badge>
      </Show>
    </>
  );
}

export const SECTION_KEY = {
  needsYou: "slpcBoard.section.needsYou",
  active: "slpcBoard.section.active",
  planned: "slpcBoard.section.planned",
  done: "slpcBoard.section.done",
} as const satisfies Record<SlpcSection, string>;

export function SlpcItemList(props: {
  items: readonly SlpcListItem[];
  total: number;
  page: number;
  agents: readonly SlpcBoardAgent[];
  groups: readonly SlpcGroupChoice[];
  bySection?: boolean;
  onPage: (page: number) => void;
  onSelectItem: (id: number) => void;
  onDrop?: (item: SlpcListItem) => void;
  onDelete?: (item: SlpcListItem) => void;
}) {
  const { t, format } = useText();
  const sections = () =>
    props.bySection
      ? SLPC_SECTIONS.map((section) => ({
          name: t(SECTION_KEY[section]),
          items: props.items.filter((item) => sectionOf(item) === section),
        })).filter((section) => section.items.length > 0)
      : itemsByChannel(props.items, props.groups);
  return (
    <div class="slpc-list-wrap">
      <ul class="slpc-list" aria-label={t("slpcBoard.list.label")}>
        <For each={sections()} keyed={(section) => section.name}>
          {(section) => (
            <>
              <li class="slpc-list-channel">
                <h2>{section().name ?? t("slpcBoard.group.none")}</h2>
                <Show when={props.bySection}>
                  <span class="slpc-muted">{format.number(section().items.length)}</span>
                </Show>
              </li>
              <For each={section().items} keyed={(item) => item.id}>
                {(item) => (
                  <li class="slpc-list-row">
                    <Button variant="ghost" class="slpc-item" onClick={() => props.onSelectItem(item().id)}>
                      <span class="slpc-item-title">{item().title}</span>
                      <span class="slpc-item-meta">
                        <span class="slpc-item-id">#{format.number(item().id)}</span>
                        <span>{t(TYPE_KEY[item().type])}</span>
                        <Owner item={item()} agents={props.agents} />
                        <Show when={item().childTotal > 0}>
                          <span class="slpc-item-children">
                            <progress max={item().childTotal} value={item().childDone} aria-hidden="true" />
                            <ItemProgress item={item()} />
                          </span>
                        </Show>
                      </span>
                      <span class="slpc-item-state">
                        <ItemFlags item={item()} />
                        <Show when={item().state !== "New" || !awaitsApproval(item())}>
                          <Badge variant={TONE_VARIANT[stateTone(item().state)]}>{t(STATE_KEY[item().state])}</Badge>
                        </Show>
                      </span>
                    </Button>
                    <Show when={props.onDelete !== undefined}>
                      <SlpcItemMenu
                        item={item()}
                        onDrop={props.onDrop && (() => props.onDrop?.(item()))}
                        onDelete={() => props.onDelete?.(item())}
                      />
                    </Show>
                  </li>
                )}
              </For>
            </>
          )}
        </For>
      </ul>
      <Show when={props.total > SLPC_PAGE_SIZE}>
        <nav class="slpc-pager" aria-label={t("slpcBoard.list.label")}>
          <IconButton
            variant="ghost"
            label={t("slpcBoard.page.previous")}
            disabled={props.page <= 1}
            onClick={() => props.onPage(props.page - 1)}
          >
            <ChevronLeft aria-hidden="true" />
          </IconButton>
          <span class="slpc-pager-status">
            {t("slpcBoard.page.status", { page: props.page, pages: pageCount(props.total) })}
          </span>
          <IconButton
            variant="ghost"
            label={t("slpcBoard.page.next")}
            disabled={!hasNextPage(props.total, props.page)}
            onClick={() => props.onPage(props.page + 1)}
          >
            <ChevronRight aria-hidden="true" />
          </IconButton>
        </nav>
      </Show>
    </div>
  );
}
