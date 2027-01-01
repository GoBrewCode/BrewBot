import type { AppTranslate } from "@brewbot/i18n";
import { sourceText } from "@brewbot/i18n/source";
import { type BrowserWindow, dialog, type OpenDialogOptions } from "electron";
import type { ChannelPlugins } from "../../backend/channel-plugins/channel-plugins";
import type { ChannelPluginStore } from "../../backend/channel-plugins/channel-plugins-store";
import { runCauseEffect } from "../../backend/effect-boundary";
import type { PluginLibrary } from "../skills/plugin-library";
import { handler, type IpcGroupHandlers, payloadHandler } from "./define-ipc-group";
import {
  parseAddPluginInput,
  parseAgentPluginChange,
  parseAgentPluginInput,
  parseChannelPluginChange,
  parseChannelPluginChannel,
  parseChannelPluginRetry,
  parseChannelPluginUsage,
  parsePluginIdInput,
  parsePluginLinkInput,
  parsePluginUpdateInput,
} from "./plugin-inputs";
import { scopedHandler } from "./scoped-handler";

interface PluginIpcDependencies {
  takePendingPluginSlug: () => string | null;
  pluginLibrary: PluginLibrary;
  channelPlugins: ChannelPlugins;
  channelStore: ChannelPluginStore;
  getMainWindow: () => BrowserWindow | null;
  translate: AppTranslate;
  notifyChanged: () => void;
}

function channelError(
  code:
    | "error.channelPlugins.channelNotFound"
    | "error.channelPlugins.agentNotFound"
    | "error.channelPlugins.remoteRefused",
): Error {
  return Object.assign(new Error(sourceText(code)), { code });
}

export function pluginIpcHandlers({
  takePendingPluginSlug,
  pluginLibrary,
  channelPlugins,
  channelStore,
  getMainWindow,
  translate,
  notifyChanged,
}: PluginIpcDependencies): Pick<IpcGroupHandlers, "plugins" | "channelPlugins"> {
  const requireChannel = (channelId: string): void => {
    if (!channelStore.channelExists(channelId)) throw channelError("error.channelPlugins.channelNotFound");
  };
  const requireAgent = (agentId: string): void => {
    if (!channelPlugins.hasAgent(agentId)) throw channelError("error.channelPlugins.agentNotFound");
  };
  const noRemote = (): never => {
    throw channelError("error.channelPlugins.remoteRefused");
  };
  const writeChannel = async (channelId: string, write: () => Promise<void>): Promise<void> => {
    requireChannel(channelId);
    await write();
    notifyChanged();
  };
  return {
    plugins: {
      takePendingListing: handler(takePendingPluginSlug),
      list: handler(() => runCauseEffect(pluginLibrary.list())),
      get: payloadHandler(parsePluginIdInput, ({ pluginId }) => runCauseEffect(pluginLibrary.get(pluginId))),
      preview: handler(async () => {
        const mainWindow = getMainWindow();
        const options: OpenDialogOptions = {
          title: translate("dialog.choosePlugin"),
          properties: ["openDirectory"],
        };
        const result = mainWindow
          ? await dialog.showOpenDialog(mainWindow, options)
          : await dialog.showOpenDialog(options);
        return result.canceled || !result.filePaths[0]
          ? null
          : runCauseEffect(pluginLibrary.preview(result.filePaths[0]));
      }),
      previewGithub: payloadHandler(parsePluginLinkInput, ({ link }) =>
        runCauseEffect(pluginLibrary.previewGithub(link)),
      ),
      add: payloadHandler(parseAddPluginInput, async (input) => {
        const summary = await runCauseEffect(pluginLibrary.add(input));
        notifyChanged();
        return summary;
      }),
      updatePreview: payloadHandler(parsePluginIdInput, async ({ pluginId }) => {
        const preview = await runCauseEffect(pluginLibrary.previewUpdate(pluginId));
        return { ...preview, groups: channelPlugins.usage(pluginId), bots: channelPlugins.agentUsage(pluginId) };
      }),
      update: payloadHandler(parsePluginUpdateInput, async ({ draftId }) => {
        const summary = await runCauseEffect(pluginLibrary.confirmUpdate(draftId));
        await runCauseEffect(channelPlugins.pluginUpdated(summary.id, summary.revision));
        notifyChanged();
        return summary;
      }),
      remove: payloadHandler(parsePluginIdInput, async ({ pluginId }) => {
        const summary = await runCauseEffect(pluginLibrary.get(pluginId));
        if (summary.builtIn) throw new Error(sourceText("error.skill.pluginBuiltIn"));
        await runCauseEffect(channelPlugins.pluginRemoved(pluginId));
        await runCauseEffect(pluginLibrary.remove(pluginId));
        notifyChanged();
      }),
    },
    channelPlugins: {
      list: scopedHandler(parseChannelPluginChannel, {
        local: async ({ channelId }) => {
          requireChannel(channelId);
          return { plugins: await runCauseEffect(channelPlugins.views(channelId)) };
        },
        remote: noRemote,
      }),
      usage: scopedHandler(parseChannelPluginUsage, {
        local: ({ pluginId }) => channelPlugins.usage(pluginId),
        remote: noRemote,
      }),
      install: scopedHandler(parseChannelPluginChange, {
        local: ({ channelId, pluginId }) =>
          writeChannel(channelId, async () => {
            const plugin = await runCauseEffect(pluginLibrary.get(pluginId));
            await runCauseEffect(channelPlugins.install(channelId, pluginId, plugin.revision));
          }),
        remote: noRemote,
      }),
      uninstall: scopedHandler(parseChannelPluginChange, {
        local: ({ channelId, pluginId }) =>
          writeChannel(channelId, () => runCauseEffect(channelPlugins.uninstall(channelId, pluginId))),
        remote: noRemote,
      }),
      retry: scopedHandler(parseChannelPluginRetry, {
        local: ({ channelId, agentId }) =>
          writeChannel(channelId, () => runCauseEffect(channelPlugins.retry({ channelId, agentId }))),
        remote: noRemote,
      }),
      forAgent: scopedHandler(parseAgentPluginInput, {
        local: async ({ agentId }) => ({ skills: await runCauseEffect(channelPlugins.forAgent(agentId)) }),
        remote: noRemote,
      }),
      agentInstall: scopedHandler(parseAgentPluginChange, {
        local: async ({ agentId, pluginId }) => {
          requireAgent(agentId);
          const plugin = await runCauseEffect(pluginLibrary.get(pluginId));
          await runCauseEffect(channelPlugins.agentInstall(agentId, pluginId, plugin.revision));
          notifyChanged();
        },
        remote: noRemote,
      }),
      agentUninstall: scopedHandler(parseAgentPluginChange, {
        local: async ({ agentId, pluginId }) => {
          requireAgent(agentId);
          await runCauseEffect(channelPlugins.agentUninstall(agentId, pluginId));
          notifyChanged();
        },
        remote: noRemote,
      }),
      agentRetry: scopedHandler(parseAgentPluginInput, {
        local: async ({ agentId }) => {
          requireAgent(agentId);
          await runCauseEffect(channelPlugins.agentRetry(agentId));
          notifyChanged();
        },
        remote: noRemote,
      }),
      agentUsage: scopedHandler(parseChannelPluginUsage, {
        local: ({ pluginId }) => channelPlugins.agentUsage(pluginId),
        remote: noRemote,
      }),
    },
  };
}
