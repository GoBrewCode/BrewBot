import { AGENT_INSTRUCTIONS_CAPABILITY } from "@brewbot/contracts/team-protocol/agent-instructions-v1";
import { TEAM_AGENT_CREATE_MODEL_CAPABILITY } from "@brewbot/contracts/team-protocol/current";
import { PROVIDER_ACCOUNTS_CAPABILITY } from "@brewbot/contracts/team-protocol/provider-accounts-v1";
import { resolveCreationModel } from "@brewbot/ui/features/agents/agent-creation-model";
import { FIRST_AGENT_SUGGESTIONS, FirstAgentSetup } from "@brewbot/ui/features/agents/FirstAgentSetup";
import { useText } from "@brewbot/ui/text";
import { createEffect, createMemo } from "solid-js";
import { useProviders } from "../../providers/providers";
import { useAuth } from "../account/account-context";
import { useCustomAgents } from "../custom-agents/custom-agents-context";
import { useSetup } from "../onboarding/onboarding-context";
import { serverCanAdminister } from "../servers/server-capabilities";
import { useServerSettings } from "../servers/server-settings";
import { useServers } from "../servers/servers-context";
import { useAgentActions } from "./agent-actions";
import { resolveAgentProfileModel } from "./agent-profile-model";
import { agentProfileNotes } from "./agent-profile-notes";
import { useAgents } from "./agents-context";
import { withHostAccountUsage } from "./host-provider-accounts";

export function WorkspaceAgentSetup() {
  const {
    agentList,
    agentSetupDraft,
    setAgentSetupDraft,
    agentSetupModelTouched,
    setAgentSetupModelTouched,
    agentSetupError,
    creatingAgent,
    cancelAgentSetup,
    modelOptions,
    agentStatus,
    serverSetupChoice,
    hostAccountLimits,
    developmentCreation,
  } = useAgents();
  const { createAgent } = useAgentActions();
  const { setupState } = useSetup();
  const { customAgents } = useCustomAgents();
  const { activeServer, activeServerSupportsCapability } = useServers();
  const {
    providerRuntimeStatuses,
    providerRuntimeDownloadsAvailable,
    downloadProviderRuntime,
    cancelProviderRuntimeDownload,
    connectProvider,
    providerAdminServerId,
    activeCustomProviders,
  } = useProviders();
  const { openServerSettings } = useServerSettings();
  const auth = useAuth();
  const text = useText();
  const accountChoice = createMemo(() => serverCanAdminister(activeServer(), PROVIDER_ACCOUNTS_CAPABILITY));
  const localProviderDownloads = createMemo(
    () => activeServer()?.kind === "local" && providerRuntimeDownloadsAvailable(),
  );
  const manageProviders = createMemo(() => activeServer()?.kind === "local" || providerAdminServerId() !== undefined);
  const openProviderSettings = (trigger: HTMLElement) => {
    const server = activeServer();
    if (server) openServerSettings(server.id, trigger, "providers");
  };
  const createModelSupported = createMemo(
    () => activeServer()?.kind !== "remote" || activeServerSupportsCapability(TEAM_AGENT_CREATE_MODEL_CAPABILITY),
  );
  const profileLoadSupported = createMemo(
    () => activeServer()?.kind !== "remote" || serverCanAdminister(activeServer(), AGENT_INSTRUCTIONS_CAPABILITY),
  );

  async function loadProfile(file: File): Promise<string[]> {
    const { readAgentProfileFile } = await import("./agent-profile-file");
    const profile = await readAgentProfileFile(file);
    const draft = agentSetupDraft();
    const model = resolveAgentProfileModel(profile, draft, createModelSupported() ? modelOptions() : [], agentStatus());
    if (model.choice) setAgentSetupModelTouched(true);
    setAgentSetupDraft({
      ...draft,
      name: profile.name,
      title: profile.title,
      purpose: profile.description ?? "",
      instructions: profile.instructions,
      suggestionId: null,
      ...model.choice,
      ...(model.choice && model.choice.provider !== draft.provider ? { providerAccountId: undefined } : {}),
    });
    return agentProfileNotes(profile, model.problem, text);
  }

  createEffect(
    () => ({
      touched: agentSetupModelTouched(),
      setup: serverSetupChoice() ?? setupState(),
      options: modelOptions(),
      status: agentStatus(),
      development: developmentCreation(),
      draft: agentSetupDraft(),
    }),
    ({ touched, setup, options, status, development, draft }) => {
      if (touched) return;
      const resolved = resolveCreationModel(setup, options, status, development);
      if (!resolved) return;
      if (
        draft.provider === resolved.provider &&
        draft.model === resolved.model &&
        draft.reasoningEffort === resolved.reasoningEffort
      )
        return;
      setAgentSetupDraft({
        ...draft,
        provider: resolved.provider,
        model: resolved.model,
        reasoningEffort: resolved.reasoningEffort,
      });
    },
  );

  return (
    <FirstAgentSetup
      value={agentSetupDraft()}
      suggestions={FIRST_AGENT_SUGGESTIONS}
      mode={agentList().length === 0 ? "first" : "additional"}
      submitting={creatingAgent()}
      error={agentSetupError()}
      modelOptions={createModelSupported() ? modelOptions() : undefined}
      agentStatus={agentStatus()}
      accountChoice={accountChoice()}
      accountUsage={accountChoice() ? withHostAccountUsage(auth.accountUsage(), hostAccountLimits()) : undefined}
      runtimeStatuses={localProviderDownloads() ? providerRuntimeStatuses() : undefined}
      customProviders={activeCustomProviders()}
      customAgents={activeServer()?.kind === "local" ? customAgents() : undefined}
      onDownloadProvider={localProviderDownloads() ? downloadProviderRuntime : undefined}
      onCancelProviderDownload={localProviderDownloads() ? cancelProviderRuntimeDownload : undefined}
      onConnectProvider={localProviderDownloads() ? connectProvider : undefined}
      onAddCustomProvider={manageProviders() ? openProviderSettings : undefined}
      onManageProviders={manageProviders() ? openProviderSettings : undefined}
      onChange={(next) => {
        const current = agentSetupDraft();
        if (
          next.provider !== current.provider ||
          next.model !== current.model ||
          next.reasoningEffort !== current.reasoningEffort ||
          next.providerAccountId !== current.providerAccountId
        )
          setAgentSetupModelTouched(true);
        setAgentSetupDraft(next);
      }}
      onLoadProfile={profileLoadSupported() ? loadProfile : undefined}
      onSubmit={createAgent}
      onCancel={agentList().length > 0 ? cancelAgentSetup : undefined}
    />
  );
}
