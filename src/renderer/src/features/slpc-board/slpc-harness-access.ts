import { createMemo } from "solid-js";
import { serverCanAdminister } from "../servers/server-capabilities";
import { useServers } from "../servers/servers-context";
import { useUsage } from "../usage/usage-context";
import { desktopSlpcBoardHost, type SlpcBoardHost } from "./slpc-board-port";
import { slpcBoardAvailable } from "./slpc-board-rail";

export function useActiveHarnessHost(): () => SlpcBoardHost | undefined {
  const { activeServer, activeServerId } = useServers();
  const usage = useUsage();
  const host = createMemo(() => {
    const server = activeServer();
    const serverId = activeServerId();
    const shown = slpcBoardAvailable(server?.kind === "local", serverCanAdminister(server), usage.slpcBoardEnabled());
    return shown && serverId !== "" ? desktopSlpcBoardHost(serverId) : undefined;
  });
  return () => host();
}
