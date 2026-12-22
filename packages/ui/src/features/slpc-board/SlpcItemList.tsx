import type { SlpcWorkItem } from "@brewbot/contracts/ipc";
import { Badge, Button, ChevronLeft, ChevronRight, IconButton, UserRound } from "@brewbot/ui";
import { AgentAvatar } from "@brewbot/ui/features/agents/AgentAvatar";
import { useText } from "@brewbot/ui/text";
import { For, Show } from "solid-js";
import {
  hasNextPage,
  PRIORITY_KEY,
  pageCount,
  ROLE_KEY,
  SLPC_PAGE_SIZE,
  type SlpcBoardAgent,
  type SlpcTone,
  STATE_KEY,
  slpcRoleOf,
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

function Owner(props: { item: SlpcWorkItem; agents: readonly SlpcBoardAgent[] }) {
  const agent = () => props.agents.find((candidate) => candidate.id === props.item.assigneeAgentId);
  return (
    <span class="slpc-owner">
      <Show when={agent()} keyed fallback={<OwnerLabel item={props.item} />}>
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

function OwnerLabel(props: { item: SlpcWorkItem }) {
  const { t } = useText();
  return (
    <>
      <UserRound class="slpc-owner-icon" aria-hidden="true" />
      <span>{props.item.assigneeLabel ?? t("slpcBoard.owner.none")}</span>
    </>
  );
}

export function SlpcItemList(props: {
  items: readonly SlpcWorkItem[];
  total: number;
  page: number;
  agents: readonly SlpcBoardAgent[];
  onPage: (page: number) => void;
  onSelectItem: (id: number) => void;
}) {
  const { t, format } = useText();
  return (
    <div class="slpc-list-wrap">
      <ul class="slpc-list" aria-label={t("slpcBoard.list.label")}>
        <For each={props.items}>
          {(item) => (
            <li class="slpc-list-row">
              <Button variant="ghost" class="slpc-item" onClick={() => props.onSelectItem(item.id)}>
                <span class="slpc-item-id">#{format.number(item.id)}</span>
                <span class="slpc-item-type">{t(TYPE_KEY[item.type])}</span>
                <span class="slpc-item-title">{item.title}</span>
                <Badge class="slpc-item-state" variant={TONE_VARIANT[stateTone(item.state)]}>
                  {t(STATE_KEY[item.state])}
                </Badge>
                <span class="slpc-item-priority">{t(PRIORITY_KEY[item.priority])}</span>
                <span class="slpc-item-role">{t(ROLE_KEY[slpcRoleOf(item.type)])}</span>
                <Owner item={item} agents={props.agents} />
              </Button>
            </li>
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
