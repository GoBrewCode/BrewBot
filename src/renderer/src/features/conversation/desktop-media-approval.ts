import type { MediaApprovalControls } from "@brewbot/ui/features/conversation/MediaApprovalCard";
import { useTurns } from "../../providers/turns";
import { useAgents } from "../agents/agents-context";
import { useServers } from "../servers/servers-context";
import { trackedMediaApproval } from "./credits-card-analytics";
import { creditsHoldControls } from "./credits-hold-controls";
import { desktopMediaApprovalDefault } from "./media-approval-default";

export function useDesktopMediaApproval(): MediaApprovalControls {
  const { activeServer, activeServerId } = useServers();
  const { agentList } = useAgents();
  const { readMediaApproval, respondToMediaApproval, respondToCreditsHold, setCreditsAskMuted } = useTurns();
  return trackedMediaApproval(
    {
      read: readMediaApproval,
      allow: respondToMediaApproval,
      setDefault: desktopMediaApprovalDefault(activeServerId),
      hold: creditsHoldControls({
        agents: agentList,
        serverId: () => activeServer()?.id,
        respond: respondToCreditsHold,
        setMuted: setCreditsAskMuted,
      }),
    },
    () => activeServer()?.kind ?? "unknown",
  );
}
