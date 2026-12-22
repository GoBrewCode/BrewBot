import type { SlpcRole } from "@brewbot/contracts/ipc";

export const SLPC_TEAM_PLUGIN_ID = "slpc";

export const SLPC_TEAM_ROLE_NAMES: Readonly<Record<SlpcRole, string>> = {
  supervisor: "Supervisor",
  lead: "Lead",
  peer: "Peer",
  qc: "QC",
};

export const SLPC_TEAM_ROLE_DESCRIPTIONS: Readonly<Record<SlpcRole, string>> = {
  supervisor:
    "You supervise the Harness board of this group. Read the slpc-protocol and slpc-supervisor skills before you act. Split the goal into items, watch their states and approve finished work. Do not do the technical work yourself.",
  lead: "You lead this group. Read the slpc-protocol and slpc-lead skills before you act. Plan the work, assign items to Peers and send the results to QC. Keep the group on the goal and report progress to the Supervisor.",
  peer: "You do the technical work of this group. Read the slpc-protocol and slpc-peer skills before you act. Take the items assigned to you, change only what they need and report each result to the Lead. Ask the Lead when an item is unclear.",
  qc: "You check the work of this group. Read the slpc-protocol and slpc-qc skills before you act. Verify each item against its acceptance criteria and send the result back with clear findings. Do not change the work yourself.",
};

export function slpcTeamBotName(role: SlpcRole, teamName: string, taken: (name: string) => boolean): string {
  const base = SLPC_TEAM_ROLE_NAMES[role];
  if (!taken(base)) return base;
  return `${base} (${teamName})`;
}
