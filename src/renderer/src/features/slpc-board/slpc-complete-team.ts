import {
  type Channel,
  type ChannelDraft,
  missingSlpcRoles,
  type SlpcChannelRole,
  type SlpcRole,
} from "@brewbot/contracts/ipc";
import { channelDraftOf, toggleChannelMember } from "../channels/channels-draft";
import { appointCompanyRole } from "./slpc-company";

const createdBots = new Map<string, string>();

export async function completeSlpcTeam(input: {
  channelId: string;
  channels: readonly Channel[];
  supervisorId: string | null;
  roles: (channelId: string) => Promise<readonly SlpcChannelRole[]>;
  save: (channelId: string, draft: ChannelDraft) => Promise<boolean>;
  setRole: (channelId: string, agentId: string, role: SlpcRole) => Promise<unknown>;
  createBot: (role: SlpcRole, teamName: string) => Promise<string>;
}): Promise<void> {
  const channel = input.channels.find((entry) => entry.id === input.channelId);
  if (!channel) throw new Error("error.slpc.invalid");
  const roles = (await input.roles(channel.id)).filter((entry) =>
    channel.members.some((member) => member.agentId === entry.agentId),
  );
  const missing = missingSlpcRoles(roles);
  if (missing.length === 0) return;
  const added: { agentId: string; role: SlpcRole }[] = [];
  for (const role of missing) {
    const key = `${channel.id}:${role}`;
    const agentId =
      (role === "supervisor" ? input.supervisorId : null) ??
      createdBots.get(key) ??
      (await input.createBot(role, channel.name));
    if (agentId !== input.supervisorId) createdBots.set(key, agentId);
    added.push({ agentId, role });
  }
  const draft = channelDraftOf(channel);
  for (const { agentId, role } of added) {
    if (!draft.members.some((member) => member.agentId === agentId)) toggleChannelMember(draft, agentId, true);
    if (role === "lead") draft.leadAgentId = agentId;
  }
  if (!(await input.save(channel.id, draft))) throw new Error("error.slpc.invalid");
  for (const { agentId, role } of added) {
    if (role === "supervisor" && !(await appointCompanyRole({ ...input, agentId, role, exceptChannelId: channel.id })))
      throw new Error("error.slpc.supervisor");
    await input.setRole(channel.id, agentId, role);
    createdBots.delete(`${channel.id}:${role}`);
  }
}
