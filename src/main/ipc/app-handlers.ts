import { CHROME_EXTENSION_URL } from "@brewbot/contracts/browser-extension";
import { bugReportFormUrl } from "@brewbot/contracts/feedback";
import { HOSTED_SERVER_CONTACT_URL } from "@brewbot/contracts/hosted-servers";
import { INPUT_LIMITS } from "@brewbot/contracts/input-limits";
import {
  type AnalyticsPreference,
  type AppInfo,
  type AppSetupState,
  type AppVariant,
  type ChatWindowTarget,
  type DashboardWindowTarget,
  type EmailWindowTarget,
  type ExternalDestination,
  type ExternalLinkBrowser,
  externalLinkAppName,
  GROK_BOT_EXPORT_URL,
} from "@brewbot/contracts/ipc";
import type { AppTranslate } from "@brewbot/i18n";
import { analyticsOnByDefault } from "@brewbot/telemetry";
import { Effect } from "effect";
import { app, type BrowserWindow, dialog, type OpenDialogOptions, type WebContents } from "electron";
import { version as developmentVersion } from "../../../package.json";
import type { AgentService } from "../../backend/agent-service";
import type { BrowserHost } from "../../backend/browser/browser-host";
import type { MailboxStore } from "../../backend/mailbox/mailbox-store";
import type { ApprovalAutomation } from "../agents/approval-automation-store";
import type { AnalyticsPreferenceService } from "../analytics/analytics-preference-service";
import type { TelemetrySwitch } from "../analytics/telemetry-preference";
import type { AppBehaviorService } from "../app-settings/app-behavior-service";
import type { AppearanceService } from "../app-settings/appearance-service";
import { listInstalledFonts } from "../app-settings/installed-fonts";
import type { InterfaceSizeService } from "../app-settings/interface-size-service";
import type { LanguageService } from "../app-settings/language-service";
import type { LogoColorService } from "../app-settings/logo-color-service";
import { readSetupState, writeSetupState } from "../app-settings/setup-store";
import { systemHourCycle } from "../app-settings/system-hour-cycle";
import type { ExternalLinkOpener, ExternalLinkPreferenceStore } from "../browser/external-link-opener";
import { feedbackFacts } from "../diagnostics/feedback";
import { exportBrewBotData, exportDiagnostics } from "../diagnostics/maintenance-service";
import { isTailscaleConnected } from "../host/private-network-detection";
import { aboveAppsScreenSupport } from "../platform/linux/linux-wayland-output";
import { MAC_PERMISSION_URLS } from "../platform/mac/mac-permission-urls";
import type { AgentDefaultsPreferenceStore } from "../preferences/agent-defaults-preference-store";
import type { AgentMemoryLimitSetting } from "../preferences/agent-memory-limit-preference-store";
import type { BusyMessageModePreferenceStore } from "../preferences/busy-message-mode-preference-store";
import type { RemoteNetworkRoutePreferenceStore } from "../preferences/remote-network-route-preference-store";
import type { RemoteSessionReusePreferenceStore } from "../preferences/remote-session-reuse-preference-store";
import type { RemoteSessionCache } from "../remote-servers/remote-session-cache";
import type { UpdateService } from "../updates/update-service";
import {
  parseAnalyticsPreference,
  parseAppAppearancePreference,
  parseAppBehaviorPreferenceChange,
  parseAppInterfaceSizePreference,
  parseAppLanguagePreference,
  parseAppLogoColorPreference,
  parseChatWindowTarget,
  parseDashboardWindowTarget,
  parseEmailWindowTarget,
  parseExternalDestination,
  parseExternalLinkPreference,
  parseRemoteNetworkRoutePreference,
  parseRemoteSessionReusePreference,
  parseRendererTimingReport,
  parseSetup,
  parseTelemetryPreference,
} from "./app-inputs";
import { stringPayload } from "./validation";

const BREWBOT_SITE = "https://openbot.run";

function draftPost(translate: AppTranslate): string {
  return encodeURIComponent(translate("app.socialFollow.draftPost", { site: "openbot.run" }));
}

const EXTERNAL_DESTINATIONS: Record<ExternalDestination, string | ((translate: AppTranslate) => string)> = {
  "agent-setup": "https://github.com/openbot-hub/openbot/blob/main/docs/TROUBLESHOOTING.md",
  "opencode-install": "https://opencode.ai/docs/",
  "opencode-auth": "https://opencode.ai/auth",
  "claude-install": "https://code.claude.com/docs",
  "hermes-install": "https://hermes-agent.nousresearch.com/docs/getting-started/installation",
  feedback: "https://x.com/intent/post?text=Feedback%20for%20BrewBot%20%40norbertbodziony%3A%20",
  "report-problem": () => bugReportFormUrl(feedbackFacts()),
  message: "https://x.com/norbertbodziony",
  changelog: "https://openbot.run/changelog",
  guides: "https://openbot.run/guides",
  discord: "https://discord.openbot.run",
  github: "https://github.com/openbot-hub/openbot",
  x: "https://x.com/OpenBot_",
  threads: "https://www.threads.com/@openbot.run",
  instagram: "https://www.instagram.com/openbot.run/",
  tiktok: "https://www.tiktok.com/@openbot.run",
  facebook: "https://www.facebook.com/profile.php?id=61595425259628",
  linkedin: "https://www.linkedin.com/company/openbot-si/",
  reddit: "https://www.reddit.com/r/OpenBot_/",
  "x-post": (translate) => `https://x.com/intent/post?text=${draftPost(translate)}`,
  "threads-post": (translate) => `https://www.threads.com/intent/post?text=${draftPost(translate)}`,
  "linkedin-post": `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(BREWBOT_SITE)}`,
  "reddit-post": (translate) =>
    `https://www.reddit.com/r/OpenBot_/submit?type=TEXT&title=${encodeURIComponent(translate("app.socialFollow.redditTitle"))}&text=${draftPost(translate)}`,
  "facebook-post": `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(BREWBOT_SITE)}`,
  "instagram-post": "https://www.instagram.com/",
  "tiktok-post": "https://www.tiktok.com/upload",
  "grok-bot-export": GROK_BOT_EXPORT_URL,
  "hosted-server-contact": HOSTED_SERVER_CONTACT_URL,
  download: DOWNLOAD_URL,
  "chrome-extension": CHROME_EXTENSION_URL,
  "mac-screen-recording": MAC_PERMISSION_URLS["screen-recording"],
};

import { runCauseEffect } from "../../backend/effect-boundary";
import type { ResourceMonitor } from "../diagnostics/resource-monitor";
import type { StartupTiming } from "../diagnostics/startup-timing";
import type { TraceFile } from "../diagnostics/trace-file";
import { openHttpLink } from "../remote-servers/message-link-relay";
import { DOWNLOAD_URL } from "../updates/download-url";
import { eventPayloadHandler, handler, type IpcGroupHandlers, payloadHandler } from "./define-ipc-group";

export interface AppIpcDependencies {
  service: AgentService;
  mailbox: MailboxStore;
  browser: BrowserHost;
  updater: UpdateService;
  setupFile: string;
  analyticsPreferences: AnalyticsPreferenceService;
  approvalAutomation: ApprovalAutomation;
  busyMessageMode: BusyMessageModePreferenceStore;
  agentDefaults: AgentDefaultsPreferenceStore;
  agentMemoryLimit: AgentMemoryLimitSetting;
  remoteSessionReuse: Pick<RemoteSessionReusePreferenceStore, "get" | "set">;
  remoteNetworkRoute: RemoteNetworkRoutePreferenceStore;
  applyRemoteNetworkRoute: () => Promise<void>;
  remoteSessionCache: Pick<RemoteSessionCache, "setEnabled">;
  externalLinkPreference: ExternalLinkPreferenceStore;
  externalLinks: ExternalLinkOpener;
  openLink: (url: string) => Promise<void>;
  appBehavior: AppBehaviorService;
  language: LanguageService;
  logoColor: LogoColorService;
  appearance: AppearanceService;
  interfaceSize: InterfaceSizeService;
  initializeAgent: () => Promise<void>;
  appVariant: AppVariant;
  analyticsCaptureUrl: string | null;
  telemetry: TelemetrySwitch;
  dynamicIslandAvailable: boolean;
  getMainWindow: () => BrowserWindow | null;
  isMainWindow: (sender: WebContents) => boolean;
  openChatWindow: (target: ChatWindowTarget) => void;
  openEmailWindow: (target: EmailWindowTarget) => void;
  openDashboardWindow: (target: DashboardWindowTarget) => void;
  chatWindowTargets: () => ChatWindowTarget[];
  trace: TraceFile;
  resources: ResourceMonitor;
  startup: StartupTiming | null;
}

export function appIpcHandlers({
  service,
  mailbox,
  browser,
  updater,
  setupFile,
  analyticsPreferences,
  approvalAutomation,
  busyMessageMode,
  agentDefaults,
  agentMemoryLimit,
  remoteSessionReuse,
  remoteNetworkRoute,
  applyRemoteNetworkRoute,
  remoteSessionCache,
  externalLinkPreference,
  externalLinks,
  openLink,
  appBehavior,
  language,
  logoColor,
  appearance,
  interfaceSize,
  initializeAgent,
  appVariant,
  analyticsCaptureUrl,
  telemetry,
  dynamicIslandAvailable,
  getMainWindow,
  isMainWindow,
  openChatWindow,
  openEmailWindow,
  openDashboardWindow,
  chatWindowTargets,
  trace,
  resources,
  startup,
}: AppIpcDependencies): Pick<IpcGroupHandlers, "app" | "maintenance"> {
  return {
    app: {
      getAppInfo: handler((): AppInfo => {
        const platform = process.platform;
        if (platform !== "darwin" && platform !== "win32" && platform !== "linux") {
          throw new Error(`Unsupported desktop platform: ${platform}`);
        }
        const version = app.isPackaged ? app.getVersion() : developmentVersion;
        const softwareRendering = !app.getGPUFeatureStatus().gpu_compositing.startsWith("enabled");
        const hourCycle = systemHourCycle();
        const aboveAppsSupport = aboveAppsScreenSupport();
        const { off: telemetryOff, installId: analyticsInstallId } = telemetry.state();
        return {
          name: app.getName(),
          version,
          platform,
          variant: appVariant,
          ...(analyticsCaptureUrl ? { analyticsCaptureUrl } : {}),
          ...(analyticsInstallId ? { analyticsInstallId } : {}),
          ...(telemetryOff ? { telemetryOff } : {}),
          ...(softwareRendering ? { softwareRendering } : {}),
          ...(service.meetEnabled ? { meetEnabled: true } : {}),
          ...(hourCycle ? { hourCycle } : {}),
          ...(aboveAppsSupport ? { aboveAppsSupport } : {}),
          ...(dynamicIslandAvailable ? {} : { dynamicIslandUnavailable: true }),
        };
      }),
      getSetupState: handler(() => runCauseEffect(readSetupState(setupFile))),
      getAnalyticsPreference: handler(() =>
        runCauseEffect(
          readSetupState(setupFile).pipe(Effect.flatMap((setup) => analyticsPreferences.read(setup.completed))),
        ),
      ),
      getAnalyticsDefault: handler(
        (): AnalyticsPreference => ({
          enabled:
            analyticsPreferences.accountAnswer() ??
            analyticsOnByDefault(app.getLocaleCountryCode(), Intl.DateTimeFormat().resolvedOptions().timeZone),
        }),
      ),
      setAnalyticsPreference: payloadHandler(parseAnalyticsPreference, (parsed) =>
        runCauseEffect(analyticsPreferences.set(parsed.enabled, parsed.chosen === true)),
      ),
      setTelemetryPreference: payloadHandler(parseTelemetryPreference, (parsed) =>
        runCauseEffect(telemetry.set(parsed.off)),
      ),
      reportRendererTiming: eventPayloadHandler(parseRendererTimingReport, (event, report) => {
        if (report.workspaceReady && isMainWindow(event.sender)) startup?.workspaceReady();
        resources.observeRendererTiming(report, { contents: event.sender, mainWindow: isMainWindow(event.sender) });
      }),
      getApprovalAutomation: handler(() => approvalAutomation.current()),
      getBusyMessageModePreference: handler(() => busyMessageMode.get()),
      getAgentDefaults: handler(() => agentDefaults.get()),
      getAgentMemoryLimitPreference: handler(() => agentMemoryLimit.get()),
      getRemoteSessionReusePreference: handler(remoteSessionReuse.get.bind(remoteSessionReuse)),
      setRemoteSessionReusePreference: payloadHandler(parseRemoteSessionReusePreference, (preference) =>
        runCauseEffect(
          remoteSessionReuse
            .set(preference)
            .pipe(Effect.tap(({ keepBetweenRuns }) => remoteSessionCache.setEnabled(keepBetweenRuns))),
        ),
      ),
      getRemoteNetworkRoute: handler(() => ({
        ...remoteNetworkRoute.get(),
        tailscaleConnected: isTailscaleConnected(),
      })),
      setRemoteNetworkRoute: payloadHandler(parseRemoteNetworkRoutePreference, async (parsed) => {
        const previous = remoteNetworkRoute.get();
        const saved = await runCauseEffect(remoteNetworkRoute.set(parsed));
        await applyRemoteNetworkRoute().catch(async (error: unknown) => {
          await runCauseEffect(remoteNetworkRoute.set(previous));
          throw error;
        });
        return { ...saved, tailscaleConnected: isTailscaleConnected() };
      }),
      getAppBehaviorPreference: handler(() => runCauseEffect(appBehavior.get())),
      setAppBehaviorPreference: payloadHandler(parseAppBehaviorPreferenceChange, (parsed) =>
        runCauseEffect(appBehavior.set(parsed)),
      ),
      getAppLanguagePreference: handler(() => language.preference),
      setAppLanguagePreference: payloadHandler(parseAppLanguagePreference, (parsed) =>
        runCauseEffect(language.set(parsed)),
      ),
      getAppLogoColorPreference: handler(() => logoColor.preference),
      setAppLogoColorPreference: payloadHandler(parseAppLogoColorPreference, (parsed) =>
        runCauseEffect(logoColor.set(parsed)),
      ),
      getAppAppearancePreference: handler(() => appearance.preference),
      setAppAppearancePreference: payloadHandler(parseAppAppearancePreference, (parsed) =>
        runCauseEffect(appearance.set(parsed)),
      ),
      listInstalledFonts: handler(() => runCauseEffect(listInstalledFonts())),
      getAppInterfaceSizePreference: handler(() => interfaceSize.preference),
      setAppInterfaceSizePreference: payloadHandler(parseAppInterfaceSizePreference, (parsed) =>
        runCauseEffect(interfaceSize.set(parsed)),
      ),
      saveSetup: payloadHandler(parseSetup, async (input): Promise<AppSetupState> => {
        const before = await runCauseEffect(readSetupState(setupFile));
        await runCauseEffect(analyticsPreferences.saveDefault(before.completed));
        const state = await runCauseEffect(writeSetupState(setupFile, input));
        await runCauseEffect(service.setPreferredProvider(input.preferredProvider, input.preferredModel));
        await initializeAgent();
        return state;
      }),
      openExternal: payloadHandler(parseExternalDestination, (parsed) => {
        if (parsed === "chrome-extension") return runCauseEffect(externalLinks.openInChrome(CHROME_EXTENSION_URL));
        const target = EXTERNAL_DESTINATIONS[parsed];
        return openLink(typeof target === "string" ? target : target(language.translate));
      }),
      getSentMessageStats: handler(() => service.readSentMessageStats()),
      openUrl: payloadHandler(stringPayload("URL", INPUT_LIMITS.browserUrl), (url) => openHttpLink(url, openLink)),
      getExternalLinkPreference: handler(() => externalLinkPreference.get()),
      setExternalLinkPreference: payloadHandler(parseExternalLinkPreference, (parsed) =>
        runCauseEffect(externalLinkPreference.set(parsed)),
      ),
      listExternalLinkBrowsers: handler(() => runCauseEffect(externalLinks.listBrowsers())),
      chooseExternalLinkApp: handler(async (): Promise<ExternalLinkBrowser | null> => {
        const mainWindow = getMainWindow();
        const options: OpenDialogOptions = {
          title: language.translate("dialog.chooseExternalLinkApp"),
          properties: ["openFile"],
          ...(process.platform === "darwin"
            ? {
                defaultPath: "/Applications",
                filters: [{ name: language.translate("dialog.filter.applications"), extensions: ["app"] }],
              }
            : {}),
        };
        const result = mainWindow
          ? await dialog.showOpenDialog(mainWindow, options)
          : await dialog.showOpenDialog(options);
        const path = result.canceled ? undefined : result.filePaths[0];
        return path ? { name: externalLinkAppName(path), path } : null;
      }),
      openChatWindow: payloadHandler(parseChatWindowTarget, openChatWindow),
      getChatWindows: handler(chatWindowTargets),
      openEmailWindow: payloadHandler(parseEmailWindowTarget, openEmailWindow),
      openDashboardWindow: payloadHandler(parseDashboardWindowTarget, openDashboardWindow),
    },
    maintenance: {
      exportData: handler(() =>
        runCauseEffect(
          exportBrewBotData({ service, mailbox, parentWindow: getMainWindow(), translate: language.translate }),
        ),
      ),
      exportDiagnostics: handler(() =>
        runCauseEffect(
          exportDiagnostics({
            service,
            browser,
            updater,
            trace,
            resources,
            parentWindow: getMainWindow(),
            translate: language.translate,
          }),
        ),
      ),
    },
  };
}
