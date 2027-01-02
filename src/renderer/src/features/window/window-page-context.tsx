import { AGENT_TASKS_CAPABILITY } from "@brewbot/contracts/team-protocol/agent-tasks-v1";
import type { SettingsPageBack, SettingsPagePlacement } from "@brewbot/ui/features/settings/SettingsDialogShell";
import type { SlpcHarnessFilter } from "@brewbot/ui/features/slpc-team/SlpcHarnessBlock";
import type { PageGroupPage } from "@brewbot/ui/features/window/page-groups";
import { createEffect, createMemo, createSignal, untrack } from "solid-js";
import { useLayout } from "../../app/layout";
import { createSimpleContext } from "../../providers/simple-context";
import { serverHasDashboard } from "../dashboard/dashboard-access";
import { serverHasStorage } from "../files/storage-usage";
import { serverSupportsCapability } from "../servers/server-capabilities";
import { useServerSettings } from "../servers/server-settings";
import { useServers } from "../servers/servers-context";
import { useSettings } from "../settings/settings-context";
import { slpcBoardAvailable } from "../slpc-board/slpc-board-rail";
import { type SlpcChannelView, useUsage } from "../usage/usage-context";

export type WindowPage =
  | "agents"
  | "tasks"
  | "schedule"
  | "workflows"
  | "usage"
  | "library"
  | "crm"
  | "slpcBoard"
  | "email"
  | "dashboard"
  | "openFactory"
  | "skills"
  | "marketplace"
  | "settings"
  | "server-settings"
  | "pricing";

export type WindowPageKind = "agents" | "settings" | "titled";

export function windowPageKind(page: WindowPage): WindowPageKind {
  if (page === "settings" || page === "server-settings") return "settings";
  return page === "agents" || page === "tasks" || page === "slpcBoard" ? "agents" : "titled";
}

export interface PricingPagePlacement {
  mount: () => HTMLElement | undefined;
  open: (leave: () => void) => void;
  close: () => void;
}

export type SettingsKind = "personal" | "server";

const context = createSimpleContext({
  name: "WindowPageProvider",
  init: () => {
    const layout = useLayout();
    const settings = useSettings();
    const serverSettings = useServerSettings();
    const usage = useUsage();
    const { activeServer, activeServerId } = useServers();
    const [settingsMounts, setSettingsMounts] = createSignal<SettingsPagePlacement | undefined>();
    const [serverSettingsQuery, setServerSettingsQuery] = createSignal("", { ownedWrite: true });
    const [openFirstServerSectionRequest, setOpenFirstServerSectionRequest] = createSignal(0);

    const [pricingLeave, setPricingLeave] = createSignal<(() => void) | null>(null);
    const [pricingMount, setPricingMount] = createSignal<HTMLElement | undefined>();
    function leavePricing() {
      const leave = untrack(pricingLeave);
      if (!leave) return;
      setPricingLeave(null);
      setPricingMount(undefined);
      leave();
    }
    const pricing: PricingPagePlacement = {
      mount: pricingMount,
      open: (leave) => {
        setPricingLeave(() => leave);
      },
      close: () => {
        setPricingLeave(null);
        setPricingMount(undefined);
      },
    };

    const basePage = createMemo<WindowPage>(() => {
      if (serverSettings.serverSettingsOpen()) return "server-settings";
      if (settings.appSettingsOpen()) return "settings";
      if (settings.skillsMarketplaceOpen()) return "marketplace";
      return usage.state.serverId ? usage.state.view : "agents";
    });
    const page = createMemo<WindowPage>(() => {
      if (pricingLeave()) return "pricing";
      return basePage();
    });

    createEffect(basePage, (_next, previous) => {
      if (previous !== undefined) leavePricing();
    });

    createEffect(settings.appSettingsOpenRequest, (request, previous) => {
      if (previous === undefined || request === previous) return;
      leavePricing();
      usage.dismissUsage();
      if (untrack(settings.skillsMarketplaceOpen)) settings.setSkillsMarketplaceOpen(false);
      if (untrack(serverSettings.serverSettingsOpen)) serverSettings.setServerSettingsOpen(false);
    });

    createEffect(serverSettings.serverSettingsOpenRequest, (request, previous) => {
      if (previous === undefined || request === previous) return;
      leavePricing();
      usage.dismissUsage();
      if (untrack(settings.skillsMarketplaceOpen)) settings.setSkillsMarketplaceOpen(false);
      if (untrack(settings.appSettingsOpen)) settings.setAppSettingsOpen(false);
    });

    createEffect(
      () => usage.state.serverId,
      (serverId) => {
        if (!serverId) return;
        if (untrack(settings.appSettingsOpen)) settings.setAppSettingsOpen(false);
        if (untrack(serverSettings.serverSettingsOpen)) serverSettings.setServerSettingsOpen(false);
        if (untrack(settings.skillsMarketplaceOpen)) settings.setSkillsMarketplaceOpen(false);
      },
    );

    createEffect(settings.skillsMarketplaceOpen, (open) => {
      if (!open) return;
      usage.dismissUsage();
      if (untrack(settings.appSettingsOpen)) settings.setAppSettingsOpen(false);
      if (untrack(serverSettings.serverSettingsOpen)) serverSettings.setServerSettingsOpen(false);
    });

    createEffect(activeServerId, (serverId, previous) => {
      if (previous === undefined || serverId === previous || !serverId) return;
      if (untrack(serverSettings.serverSettingsOpen)) untrack(() => serverSettings.openServerSettings(serverId, null));
    });

    const [personalBack, setPersonalBack] = createSignal<SettingsPageBack | null>(null);
    const [serverBack, setServerBack] = createSignal<SettingsPageBack | null>(null);
    const [marketplaceBack, setMarketplaceBack] = createSignal<SettingsPageBack | null>(null);
    const [factoryBack, setFactoryBack] = createSignal<SettingsPageBack | null>(null);
    const [factoryForward, setFactoryForward] = createSignal<{ name: string; forward: () => void } | null>(null);
    const placementFor = (kind: SettingsKind) =>
      createMemo<SettingsPagePlacement | undefined>(() => {
        const mounts = settingsMounts();
        if (!mounts || page() !== (kind === "personal" ? "settings" : "server-settings")) return undefined;
        return { ...mounts, onBack: (back) => (kind === "personal" ? setPersonalBack(back) : setServerBack(back)) };
      });
    const placements = { personal: placementFor("personal"), server: placementFor("server") };

    function settingsPlacement(kind: SettingsKind): SettingsPagePlacement | undefined {
      return placements[kind]();
    }

    function pageBack(): SettingsPageBack | null {
      if (page() === "settings") return personalBack();
      if (page() === "marketplace") return marketplaceBack();
      if (page() === "openFactory") return factoryBack();
      return page() === "server-settings" ? serverBack() : null;
    }

    function pageForward(): { name: string; forward: () => void } | null {
      return page() === "openFactory" ? factoryForward() : null;
    }

    function showAgents() {
      leavePricing();
      settings.setAppSettingsOpen(false);
      serverSettings.setServerSettingsOpen(false);
      settings.setSkillsMarketplaceOpen(false);
      usage.dismissUsage();
      layout.setNarrowPane("conversation");
    }

    return {
      page,
      conversationCovered: () => page() !== "agents" || (layout.narrowWindow() && layout.narrowPane() === "workspace"),
      setSettingsMounts,
      settingsPlacement,
      serverSettingsQuery,
      setServerSettingsQuery: (query: string) => setServerSettingsQuery(query),
      openFirstServerSectionRequest,
      openFirstServerSection: () => setOpenFirstServerSectionRequest((request) => request + 1),
      pageBack,
      pageForward,
      setFactoryForward: (forward: { name: string; forward: () => void } | null) => setFactoryForward(forward),
      setMarketplaceBack: (back: SettingsPageBack | null) => setMarketplaceBack(back),
      setFactoryBack: (back: SettingsPageBack | null) => setFactoryBack(back),
      pricing,
      setPricingMount: (element: HTMLElement | undefined) => setPricingMount(element),
      leavePricing,
      showAgents,
      toggleAgentList() {
        const listShown = page() === "agents" && layout.narrowPane() === "workspace";
        showAgents();
        if (!listShown) layout.setNarrowPane("workspace");
      },
      openTasks(source: HTMLElement | null, channelId?: string) {
        leavePricing();
        const serverId = activeServerId();
        if (serverId) usage.openTasks(serverId, source, channelId);
      },
      openSchedule(source: HTMLElement | null) {
        leavePricing();
        const serverId = activeServerId();
        if (serverId) usage.openSchedule(serverId, source);
      },
      openWorkflows(source: HTMLElement | null, workflow?: { serverId: string; workflowId: string }) {
        leavePricing();
        const serverId = workflow?.serverId ?? activeServerId();
        if (serverId) usage.openWorkflows(serverId, source, workflow?.workflowId);
      },
      openUsage(source: HTMLElement | null) {
        leavePricing();
        const serverId = activeServerId();
        if (serverId) usage.openUsage(serverId, source);
      },
      openLibrary(source: HTMLElement | null) {
        leavePricing();
        const serverId = activeServerId();
        if (serverId) usage.openLibrary(serverId, source);
      },
      openCrm(source: HTMLElement | null, connectors = false) {
        leavePricing();
        const serverId = activeServerId();
        if (serverId) usage.openCrm(serverId, source, connectors);
      },
      openSlpcBoard(source: HTMLElement | null, filter?: SlpcHarnessFilter, channelView?: SlpcChannelView) {
        leavePricing();
        const serverId = activeServerId();
        if (serverId) usage.openSlpcBoard(serverId, source, filter, channelView);
      },
      openSkills(source: HTMLElement | null, agentId?: string) {
        leavePricing();
        const serverId = activeServerId();
        if (serverId) usage.openSkills(serverId, source, agentId);
      },
      openOpenFactory(source: HTMLElement | null) {
        leavePricing();
        const serverId = activeServerId();
        if (serverId) usage.openOpenFactory(serverId, source);
      },
      openEmail(source: HTMLElement | null) {
        leavePricing();
        const serverId = activeServerId();
        if (serverId) usage.openEmail(serverId, source);
      },
      openDashboard(source: HTMLElement | null) {
        leavePricing();
        const serverId = activeServerId();
        if (serverId) usage.openDashboard(serverId, source);
      },
      openSettings(source: HTMLElement | null) {
        leavePricing();
        settings.openAppSettings(source);
      },
      pageAvailable(page: PageGroupPage): boolean {
        const server = activeServer();
        if (page === "slpcBoard") return slpcBoardAvailable(server, usage.slpcBoardEnabled());
        if (page === "tasks")
          return !server || server.kind === "local" || serverSupportsCapability(server, AGENT_TASKS_CAPABILITY);
        if (page === "dashboard") return serverHasDashboard(server);
        if (page === "library") return serverHasStorage(server);
        return true;
      },
    };
  },
});

export const WindowPageProvider = context.provider;
export const useWindowPage = context.use;
export type WindowPageApi = ReturnType<typeof useWindowPage>;

export function openWindowPage(windowPage: WindowPageApi, page: PageGroupPage, source: HTMLElement | null) {
  if (page === "slpcBoard") windowPage.openSlpcBoard(source);
  else if (page === "tasks") windowPage.openTasks(source);
  else if (page === "dashboard") windowPage.openDashboard(source);
  else if (page === "library") windowPage.openLibrary(source);
  else if (page === "workflows") windowPage.openWorkflows(source);
  else if (page === "openFactory") windowPage.openOpenFactory(source);
  else windowPage.openSchedule(source);
}
