import type { ProviderAdminDesktopApi } from "@brewbot/contracts/ipc";
import type { ProviderKeyApi } from "@brewbot/ui/features/settings/OpenCodeKeyDialog";

export const providerKeyApi: ProviderKeyApi = {
  getProviderApiKeyState: (provider) => window.brewbot.getProviderApiKeyState(provider),
  setProviderApiKey: (input) => window.brewbot.setProviderApiKey(input),
  clearProviderApiKey: (provider) => window.brewbot.clearProviderApiKey(provider),
  openExternal: (destination) => window.brewbot.openExternal(destination),
};

export function hostProviderKeyApi(
  admin: () => ProviderAdminDesktopApi,
  serverId: string,
  openExternal: ProviderKeyApi["openExternal"] = (destination) => window.brewbot.openExternal(destination),
): ProviderKeyApi {
  return {
    onHost: true,
    getProviderApiKeyState: (provider) => admin().getApiKeyState(provider, serverId),
    setProviderApiKey: (input) => admin().setApiKey(input, serverId),
    clearProviderApiKey: (provider) => admin().clearApiKey(provider, serverId),
    openExternal,
  };
}
