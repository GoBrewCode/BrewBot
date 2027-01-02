import { isUpdateActivePhase } from "@brewbot/contracts/ipc";
import { CRM_CAPABILITY } from "@brewbot/contracts/team-protocol/crm-v1";
import { MACHINE_RESOURCES_CAPABILITY } from "@brewbot/contracts/team-protocol/machine-resources-v1";
import { STORAGE_USER_FILES_CAPABILITY } from "@brewbot/contracts/team-protocol/storage-user-files-v1";
import { ServerMenu } from "@brewbot/ui/features/servers/ServerMenu";
import { PageRail, type PageRailPage } from "@brewbot/ui/features/window/PageRail";
import { PAGE_GROUPS, type PageGroupEntry } from "@brewbot/ui/features/window/page-groups";
import { useText } from "@brewbot/ui/text";
import { createEffect, Show } from "solid-js";
import { appPort } from "../../app/app-port";
import { useLayout } from "../../app/layout";
import {
  AgentUsagePanel,
  DashboardPage,
  LibraryPanel,
  MarketplaceModal,
  OpenFactoryPage,
  ServerSettingsModal,
  SettingsModal,
  SlpcBoardPage,
  WorkflowsPage,
} from "../../app/lazy-views";
import { usePlatform } from "../../providers/platform";
import { useAuth } from "../account/account-context";
import { useAgents } from "../agents/agents-context";
import { useCustomAgents } from "../custom-agents/custom-agents-context";
import {
  hostedPlanStorageGb,
  LIBRARY_FILES_INPUT,
  prefetchStorageUsage,
  serverHasStorage,
} from "../files/storage-usage";
import { openFactoryAvailable } from "../openfactory/openfactory-access";
import { useServerActions } from "../servers/server-actions";
import { serverCanAdminister, serverSupportsCapability } from "../servers/server-capabilities";
import { useServerSettings } from "../servers/server-settings";
import { useServers } from "../servers/servers-context";
import { useSettings } from "../settings/settings-context";
import { useUpdates } from "../updates/updates-context";
import { usePlanLimitRows } from "../usage/plan-limit-rows";
import { useUsage } from "../usage/usage-context";
import { usagePort } from "../usage/usage-port";
import { prefetchUsageReport, USAGE_WARM_UP_DELAY_MS } from "../usage/usage-report-cache";
import { createWorkflowMediaCredits } from "../workflows/workflow-media-credits";
import { desktopMediaCredits } from "../workflows/workflows-port";
import { useWrapped } from "../wrapped/wrapped-context";
import { createRailServerResources } from "./rail-server-resources";
import { openWindowPage, useWindowPage } from "./window-page-context";

const RAIL_PAGES = [
  SlpcBoardPage,
  DashboardPage,
  MarketplaceModal,
  LibraryPanel,
  WorkflowsPage,
  SettingsModal,
  ServerSettingsModal,
];

export function WorkspacePageRail(props: { hidden: boolean }) {
  const text = useText();
  const windowPage = useWindowPage();
  const wrapped = useWrapped();
  const { openAppSettings, setSkillsMarketplaceOpen, setPendingPluginSlug, setPendingPluginConnect } = useSettings();
  const usage = useUsage();
  const updates = useUpdates();
  const layout = useLayout();
  const { activeServer } = useServers();
  const platform = usePlatform();
  const serverActions = useServerActions();
  const { openServerSettings, serverSettingsTarget, serverSettingsShownSection } = useServerSettings();
  const logo = () => {
    const info = platform.appInfo();
    return info && info.platform !== "darwin" ? { variant: info.variant } : undefined;
  };
  const usageRows = usePlanLimitRows();
  function readyUsageServerId(): string | undefined {
    const server = activeServer();
    return server && (server.kind === "local" || server.state === "online") ? server.id : undefined;
  }
  function preloadUsage(serverId: string | undefined) {
    void AgentUsagePanel.preload();
    if (serverId) prefetchUsageReport(usagePort(), serverId);
  }
  createEffect(
    () => (props.hidden ? undefined : readyUsageServerId()),
    (serverId) => {
      if (!serverId) return;
      const timer = setTimeout(() => {
        preloadUsage(serverId);
        for (const page of RAIL_PAGES) void page.preload();
      }, USAGE_WARM_UP_DELAY_MS);
      return () => clearTimeout(timer);
    },
  );
  const auth = useAuth();
  const { refreshHostAccountUsage } = useAgents();
  async function refreshUsage() {
    const key = auth.accountUsageTargetKey();
    await Promise.all([refreshHostAccountUsage(), key && auth.refreshAccountUsage(key)]);
  }
  const mediaCredits = createWorkflowMediaCredits(
    () => (windowPage.page() === "workflows" ? usage.state.serverId : null),
    desktopMediaCredits,
  );
  const serverResources = createRailServerResources({
    target: () => {
      const server = activeServer();
      return serverCanAdminister(server, MACHINE_RESOURCES_CAPABILITY) &&
        (server.kind === "local" || server.state === "online")
        ? server.id
        : null;
    },
    title: () => activeServer()?.name ?? text.t("sidebar.topbar.localServer"),
    read: (serverId) => window.brewbot.storage.getMachineMetrics(serverId),
    storageGb: () => hostedPlanStorageGb(activeServer()),
    countsUserFiles: () => {
      const server = activeServer();
      return server !== undefined && serverSupportsCapability(server, STORAGE_USER_FILES_CAPABILITY);
    },
    getDisk: (serverId) => window.brewbot.storage.getDisk(serverId),
    onOpenStorage: (serverId) => openServerSettings(serverId, null, "storage"),
  });
  const { customAgentUsage } = useCustomAgents();
  const localAgentUsage = () => (activeServer()?.kind === "local" ? customAgentUsage() : []);
  const sidebarHidden = () =>
    layout.narrowWindow()
      ? windowPage.page() !== "agents" || layout.narrowPane() === "conversation"
      : layout.leftPanelCompact();
  const updateNotice = () => {
    const phase = updates.status().phase;
    if (!sidebarHidden() || !isUpdateActivePhase(phase)) return undefined;
    return text.t(phase === "ready" || phase === "installing" ? "account.update.ready" : "account.update.available");
  };
  const crmShown = () => serverCanAdminister(activeServer(), CRM_CAPABILITY) && usage.crmEnabled() === true;
  function crmRailAction(): ((button: HTMLElement) => void) | undefined {
    return crmShown() ? windowPage.openCrm : undefined;
  }

  function openFactoryRailAction(): ((button: HTMLElement) => void) | undefined {
    return openFactoryAvailable(activeServer()) ? windowPage.openOpenFactory : undefined;
  }
  function groupRailAction(entry: PageGroupEntry): ((button: HTMLElement) => void) | undefined {
    const page = PAGE_GROUPS[entry].find((member) => windowPage.pageAvailable(member));
    return page ? (button) => openWindowPage(windowPage, page, button) : undefined;
  }
  function dashboardWindowAction(): (() => void) | undefined {
    const server = activeServer();
    if (!server || !windowPage.pageAvailable("dashboard") || !platform.appInfo() || platform.secondaryWindow)
      return undefined;
    return () => void appPort().openDashboardWindow({ serverId: server.id });
  }
  function crmConnectorsAction(): ((button: HTMLElement) => void) | undefined {
    if (!crmShown()) return undefined;
    return (button) => windowPage.openCrm(button, true);
  }
  const current = (): PageRailPage | null => {
    const page = windowPage.page();
    if (page === "agents") return "agents";
    if (page === "server-settings") {
      const providers =
        serverSettingsShownSection() === "providers" && serverSettingsTarget()?.id === activeServer()?.id;
      return providers ? "providers" : null;
    }
    return page === "pricing" ? null : page;
  };
  return (
    <PageRail
      hidden={props.hidden}
      current={current()}
      pinned={layout.railPinned()}
      onPinChange={layout.setRailPinned}
      usageRows={usageRows()}
      onRefreshUsage={refreshUsage}
      usagePace={{ shown: layout.usagePaceShown(), onChange: layout.setUsagePaceShown }}
      customAgentUsage={localAgentUsage()}
      serverResources={serverResources()}
      mediaCredits={mediaCredits()}
      onMediaCredits={(provider) => {
        windowPage.leavePricing();
        setPendingPluginConnect(false);
        setPendingPluginSlug(provider);
        setSkillsMarketplaceOpen(true);
      }}
      onAgents={() => {
        if (layout.narrowWindow()) {
          windowPage.toggleAgentList();
          return;
        }
        windowPage.showAgents();
        if (layout.sidebarClosed()) layout.setSidebarClosed(false);
      }}
      onDashboard={groupRailAction("dashboard")}
      onDashboardWindow={dashboardWindowAction()}
      onPreloadWorkflows={() => void WorkflowsPage.preload()}
      onSchedule={openFactoryRailAction() ? undefined : groupRailAction("schedule")}
      onOpenFactory={openFactoryRailAction()}
      onPreloadOpenFactory={() => void OpenFactoryPage.preload()}
      onWorkflows={groupRailAction("workflows")}
      onUsage={(button) => openAppSettings(button, "usage")}
      onPreloadUsage={() => preloadUsage(readyUsageServerId())}
      onPreloadLibrary={() => {
        const server = activeServer();
        if (!serverHasStorage(server)) return;
        void LibraryPanel.preload();
        prefetchStorageUsage({ serverId: server.id, input: LIBRARY_FILES_INPUT });
      }}
      onCrm={crmRailAction()}
      onCrmConnectors={crmConnectorsAction()}
      onSlpcBoard={openFactoryRailAction() ? undefined : groupRailAction("slpcBoard")}
      onOffice={
        openFactoryRailAction() || !windowPage.pageAvailable("slpcBoard")
          ? undefined
          : (button) => windowPage.openSlpcBoard(button, undefined, { channelId: null, office: true })
      }
      onSkills={(button) => windowPage.openSkills(button)}
      wide={layout.railWide()}
      onWideChange={layout.setRailWide}
      hiddenItems={layout.railHidden()}
      onHiddenChange={layout.setRailHidden}
      onMarketplace={() => {
        windowPage.leavePricing();
        setSkillsMarketplaceOpen(true);
      }}
      onSettings={(button) => (updateNotice() ? openAppSettings(button, "updates") : windowPage.openSettings(button))}
      settingsNotice={updateNotice()}
      logo={logo()}
      server={
        <Show when={platform.appInfo()}>
          <ServerMenu
            rail
            serverName={activeServer()?.name ?? text.t("sidebar.topbar.localServer")}
            servers={serverActions.orderedServers()}
            view={layout.serverView()}
            onViewChange={layout.setServerView}
            onSelect={serverActions.select}
            onAdd={serverActions.add}
            onCreateLocal={serverActions.addMenuCreateLocal()}
            onInstallServer={serverActions.addMenuInstallServer()}
            addCreatesServer={serverActions.addCreatesServer()}
            hiddenServers={serverActions.hiddenServers()}
            wrapped={wrapped.entry()}
            {...serverActions.callbacks}
          />
        </Show>
      }
    />
  );
}
