import type { BrewBotDesktopApi } from "@brewbot/contracts/ipc";

export interface ProvidersPort {
  cancelProviderCodeLogin: BrewBotDesktopApi["cancelProviderCodeLogin"];
  connectProvider: BrewBotDesktopApi["connectProvider"];
  connectProviderInMainlandChina: BrewBotDesktopApi["connectProviderInMainlandChina"];
  cancelProviderSignIn: BrewBotDesktopApi["cancelProviderSignIn"];
  refreshAgentProviders: BrewBotDesktopApi["refreshAgentProviders"];
  setProviderOn: BrewBotDesktopApi["setProviderOn"];
  restartProvider: BrewBotDesktopApi["restartProvider"];
  cancelProviderRestart: BrewBotDesktopApi["cancelProviderRestart"];
  chooseInstalledCli: BrewBotDesktopApi["chooseInstalledCli"];
  startProviderCodeLogin: BrewBotDesktopApi["startProviderCodeLogin"];
  providerRuntimes: BrewBotDesktopApi["providerRuntimes"];
  connectProviderAccount: BrewBotDesktopApi["connectProviderAccount"];
  connectProviderAccountKey: BrewBotDesktopApi["connectProviderAccountKey"];
  cancelProviderAccountSignIn: BrewBotDesktopApi["cancelProviderAccountSignIn"];
  renameProviderAccount: BrewBotDesktopApi["renameProviderAccount"];
  removeProviderAccount: BrewBotDesktopApi["removeProviderAccount"];
  setProviderAccountPool: BrewBotDesktopApi["setProviderAccountPool"];
  setLiveVoiceAccount: BrewBotDesktopApi["setLiveVoiceAccount"];
  signOutProvider: BrewBotDesktopApi["signOutProvider"];
  providerUsageResets: BrewBotDesktopApi["providerUsageResets"];
  resetProviderUsage: BrewBotDesktopApi["resetProviderUsage"];
  providerAdmin: BrewBotDesktopApi["providerAdmin"];
}

export function providersPort(): ProvidersPort {
  return window.openbot;
}
