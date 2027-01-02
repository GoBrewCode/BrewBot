import { Spinner } from "@brewbot/ui";
import { useText } from "@brewbot/ui/text";
import { createEffect, Loading, Match, Show, Switch } from "solid-js";
import {
  AgentUsagePanel,
  CrmPage,
  DashboardPage,
  EmailPage,
  LibraryPanel,
  OpenFactoryPage,
  SkillsPage,
  SlpcBoardPage,
  WorkflowsPage,
} from "../../app/lazy-views";
import { SkillsMarketplace } from "../../app/WorkspaceOverlays";
import type { FollowUpSearch } from "../follow-ups/FollowUps";
import { openFactoryAvailable } from "../openfactory/openfactory-access";
import { SchedulePanel } from "../schedule/SchedulePanel";
import { useServers } from "../servers/servers-context";
import { UsageMachine } from "../usage/UsageMachine";
import { useUsage } from "../usage/usage-context";
import { WindowGroupBar } from "./PageGroupBar";
import { SettingsPage } from "./SettingsPage";
import { type SettingsKind, useWindowPage } from "./window-page-context";

export function WindowPageView(props: { followUps: FollowUpSearch | undefined }) {
  const { t } = useText();
  const pageSpinner = () => (
    <div
      role="status"
      aria-label={t("common.loading")}
      style={{ display: "grid", "place-items": "center", "min-height": "40vh" }}
    >
      <Spinner size="lg" />
    </div>
  );
  const windowPage = useWindowPage();
  const usage = useUsage();
  const { servers } = useServers();
  const factoryUnavailable = () =>
    usage.state.view === "openFactory" &&
    !openFactoryAvailable(servers().find((server) => server.id === usage.state.serverId));
  createEffect(factoryUnavailable, (unavailable) => {
    if (unavailable && !windowPage.pageAvailable("slpcBoard")) usage.closeUsage();
  });
  const settingsKind = (): SettingsKind | null => {
    const page = windowPage.page();
    if (page === "settings") return "personal";
    return page === "server-settings" ? "server" : null;
  };
  const hostName = (serverId: string) =>
    servers().find((server) => server.id === serverId)?.name ?? t("app.page.serverFallback");
  return (
    <Show
      when={windowPage.page() !== "pricing"}
      fallback={<div class="window-page-portal" ref={windowPage.setPricingMount} />}
    >
      <Show
        when={settingsKind() ? null : usage.state.serverId}
        fallback={
          <Show when={settingsKind()} keyed fallback={<SkillsMarketplace />}>
            {(kind) => <SettingsPage kind={kind} followUps={props.followUps} />}
          </Show>
        }
      >
        {(serverId) => (
          <>
            <Show when={usage.state.view !== "slpcBoard"}>
              <WindowGroupBar page={usage.state.view} />
            </Show>
            <Switch
              fallback={
                <Loading>
                  <AgentUsagePanel
                    serverId={serverId()}
                    hostName={hostName(serverId())}
                    agentId={usage.state.agentId}
                    onBack={usage.closeUsage}
                    machine={<UsageMachine serverId={serverId()} />}
                  />
                </Loading>
              }
            >
              <Match when={usage.state.view === "schedule"}>
                <SchedulePanel serverId={serverId()} hostName={hostName(serverId())} onBack={usage.closeUsage} />
              </Match>
              <Match when={usage.state.view === "workflows"}>
                <Loading>
                  <WorkflowsPage serverId={serverId()} />
                </Loading>
              </Match>
              <Match when={usage.state.view === "library"}>
                <Loading>
                  <LibraryPanel serverId={serverId()} />
                </Loading>
              </Match>
              <Match when={usage.state.view === "crm"}>
                <Loading>
                  <CrmPage serverId={serverId()} />
                </Loading>
              </Match>
              <Match
                when={
                  usage.state.view === "slpcBoard" || (factoryUnavailable() && windowPage.pageAvailable("slpcBoard"))
                }
              >
                <Loading>
                  <SlpcBoardPage serverId={serverId()} />
                </Loading>
              </Match>
              <Match when={usage.state.view === "openFactory" && !factoryUnavailable()}>
                <Loading fallback={pageSpinner()}>
                  <OpenFactoryPage />
                </Loading>
              </Match>
              <Match when={usage.state.view === "skills"}>
                <Loading fallback={pageSpinner()}>
                  <SkillsPage serverId={serverId()} agentId={usage.state.agentId} onBack={usage.closeUsage} />
                </Loading>
              </Match>
              <Match when={usage.state.view === "dashboard"}>
                <Loading>
                  <DashboardPage serverId={serverId()} />
                </Loading>
              </Match>
              <Match when={usage.state.view === "email"}>
                <Loading>
                  <EmailPage serverId={serverId()} />
                </Loading>
              </Match>
            </Switch>
          </>
        )}
      </Show>
    </Show>
  );
}
