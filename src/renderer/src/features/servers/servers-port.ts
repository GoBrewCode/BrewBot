import type { BrewBotDesktopApi, ServerSummary } from "@brewbot/contracts/ipc";

export interface ServersPort {
  agent: Pick<
    BrewBotDesktopApi["agent"],
    | "getStatus"
    | "listAgents"
    | "listConversationReads"
    | "listHiddenAgents"
    | "listAgentNotificationLevels"
    | "listMcpServers"
    | "listModels"
    | "removeMcpServer"
    | "saveMcpServer"
    | "setMcpServerEnabled"
    | "testMcpServer"
    | "signInMcpServer"
    | "mcpSignInPage"
    | "mcpSignInRelay"
    | "openMcpSignInRelay"
    | "completeMcpSignInRelay"
    | "cancelMcpSignIn"
    | "signOutMcpServer"
    | "listMcpSignIns"
    | "mcpSignInApp"
    | "saveMcpSignInApp"
    | "removeMcpSignInApp"
  >;
  events: BrewBotDesktopApi["events"];
  auth: Pick<BrewBotDesktopApi["auth"], "onEvent">;
  browser: Pick<BrewBotDesktopApi["browser"], "setVisible">;
  hostAdmin: Pick<
    BrewBotDesktopApi["hostAdmin"],
    "cancelUpdate" | "getUpdateStatus" | "restartHost" | "rotateHostKey" | "startUpdate" | "updateIdentity"
  >;
  hostedServers: Pick<
    BrewBotDesktopApi["hostedServers"],
    "list" | "openCheckout" | "openCustomCheckout" | "restart" | "wake"
  >;
  localServers: BrewBotDesktopApi["localServers"];
  host: Pick<
    BrewBotDesktopApi["host"],
    | "configure"
    | "getRemoteControlPolicy"
    | "getStatus"
    | "onEvent"
    | "recheckScreenRecording"
    | "rotateIdentityKey"
    | "setRemoteControlPolicy"
    | "start"
    | "stop"
    | "stopRemoteControl"
    | "updateIdentity"
  >;
  notifications: Pick<BrewBotDesktopApi["notifications"], "onOpened" | "onWorkflowOpened">;
  remoteDesktop: Pick<
    BrewBotDesktopApi["remoteDesktop"],
    "checkSetup" | "connect" | "disconnect" | "list" | "openSetup" | "test"
  >;
  servers: Pick<
    BrewBotDesktopApi["servers"],
    | "getPresenceFor"
    | "join"
    | "list"
    | "onEvent"
    | "onPresence"
    | "refreshIdentity"
    | "remove"
    | "reorder"
    | "retryConnection"
    | "select"
    | "setHidden"
    | "setMuted"
    | "setNotificationLevel"
  >;
}

export function serversPort(): ServersPort {
  return window.brewbot;
}

export type ServerAdminPort = Pick<
  BrewBotDesktopApi["host"],
  "getPresence" | "listMembers" | "listInvites" | "createInvite" | "updateMember" | "removeMember" | "revokeInvite"
>;

export function serverAdminPort(server: Pick<ServerSummary, "id" | "kind">): ServerAdminPort {
  if (server.kind === "local") return window.brewbot.host;
  const serverId = server.id;
  return {
    getPresence: () => window.brewbot.servers.getPresenceFor(serverId),
    listMembers: () => window.brewbot.servers.listMembers(serverId),
    listInvites: () => window.brewbot.servers.listInvites(serverId),
    createInvite: (input) => window.brewbot.servers.createInvite(input, serverId),
    updateMember: (input) => window.brewbot.servers.updateMember(input, serverId),
    removeMember: (memberId) => window.brewbot.servers.removeMember(memberId, serverId),
    revokeInvite: (inviteId) => window.brewbot.servers.revokeInvite(inviteId, serverId),
  };
}

export async function activeServerId(): Promise<string> {
  if (!window.brewbot) return "local";
  return (await window.brewbot.servers.list()).find((item) => item.active)?.id ?? "local";
}
