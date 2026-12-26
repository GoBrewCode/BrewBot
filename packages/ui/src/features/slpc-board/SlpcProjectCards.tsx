import type { SlpcDepartmentCounts } from "@brewbot/contracts/ipc";
import { Badge, Button } from "@brewbot/ui";
import { AgentAvatar } from "@brewbot/ui/features/agents/AgentAvatar";
import { useText } from "@brewbot/ui/text";
import { For, Show } from "solid-js";
import type { SlpcBoardAgent, SlpcGroupChoice } from "./slpc-board-model";

const FACES = 5;

export function SlpcProjectCards(props: {
  projects: readonly SlpcGroupChoice[];
  counts: readonly SlpcDepartmentCounts[];
  agents: readonly SlpcBoardAgent[];
  onOpen: (channelId: string) => void;
  onNew?: (() => void) | undefined;
}) {
  const { t, format } = useText();
  const card = (project: () => SlpcGroupChoice) => {
    const counts = () => props.counts.find((entry) => entry.channelId === project().id);
    const team = () => props.agents.filter((agent) => project().memberIds?.includes(agent.id));
    const done = () =>
      t("slpcBoard.org.done", { done: format.number(counts()?.done ?? 0), total: format.number(counts()?.total ?? 0) });
    return (
      <li>
        <Button variant="ghost" class="slpc-project" onClick={() => props.onOpen(project().id)}>
          <span class="slpc-project-name">{project().name}</span>
          <span class="slpc-project-team">
            <For each={team().slice(0, FACES)} keyed={(agent) => agent.id}>
              {(agent) => <AgentAvatar agent={agent()} class="slpc-project-face" motion="hover" />}
            </For>
            <Show when={team().length > FACES}>
              <span class="slpc-muted">+{format.number(team().length - FACES)}</span>
            </Show>
          </span>
          <span class="slpc-org-progress">
            <Show when={counts()} fallback={<span>{t("slpcBoard.channels.empty")}</span>}>
              {(entry) => (
                <>
                  <progress max={entry().total} value={entry().done} aria-hidden="true" />
                  <span>{done()}</span>
                  <Show when={entry().pendingApproval > 0}>
                    <Badge variant="warning-light">
                      {t("slpcBoard.org.waiting", { count: format.number(entry().pendingApproval) })}
                    </Badge>
                  </Show>
                  <Show when={entry().blocked > 0}>
                    <Badge variant="secondary">
                      {t("slpcBoard.org.blocked", { count: format.number(entry().blocked) })}
                    </Badge>
                  </Show>
                </>
              )}
            </Show>
          </span>
        </Button>
      </li>
    );
  };
  return (
    <Show
      when={props.projects.length > 0}
      fallback={
        <div class="slpc-empty">
          <h2>{t("slpcBoard.projects.empty")}</h2>
          <Show when={props.onNew}>
            {(create) => (
              <Button size="sm" onClick={() => create()()}>
                {t("sidebar.projects.new")}
              </Button>
            )}
          </Show>
        </div>
      }
    >
      <ul class="slpc-projects" aria-label={t("sidebar.projects.title")}>
        <For each={props.projects} keyed={(project) => project.id}>
          {card}
        </For>
      </ul>
    </Show>
  );
}
