import type {
  Channel,
  ChannelDraft,
  CreateAgentInput,
  SlpcChannelRole,
  SlpcCompanyRole,
  SlpcRole,
} from "@brewbot/contracts/ipc";
import { newAgentInput } from "../agents/agent-create-input";
import { channelDraftOf, toggleChannelMember } from "../channels/channels-draft";

const COMPANY_BOTS = {
  supervisor: {
    name: "CEO",
    purpose: "Takes each goal from the Chief of staff, gives it to the right departments and follows it to the end.",
    instructions:
      "You are the CEO of this company of bots. You hold the SLPC role Supervisor in every department. Use the skill slpc-supervisor.",
  },
  chief: {
    name: "Chief of staff",
    purpose: "Talks with the person, gives each goal to the Supervisor and reports the progress of all departments.",
    instructions:
      "You are the Chief of staff of this company of bots. You lead the company, work directly for the person, and are a member of every department. Use the skill slpc-chief.",
  },
  lead: {
    name: "Lead",
    purpose: "Splits each goal of the team into work items, gives them to the Peers and checks the result.",
    instructions: "You hold the SLPC role Lead in this team. Use the skill slpc-lead.",
  },
  peer: {
    name: "Peer",
    purpose: "Does the work items that the Lead of the team gives it.",
    instructions: "You hold the SLPC role Peer in this team. Use the skill slpc-peer.",
  },
  qc: {
    name: "QC",
    purpose: "Checks each finished work item of the team before it is closed.",
    instructions: "You hold the SLPC role QC in this team. Use the skill slpc-qc.",
  },
} as const satisfies Record<SlpcRole, { name: string; purpose: string; instructions: string }>;

export function companyBotName(role: SlpcCompanyRole): string {
  return COMPANY_BOTS[role].name;
}

export function defaultChief<T extends { title?: string | undefined }>(agents: readonly T[]): T | undefined {
  const title = COMPANY_BOTS.chief.name.toLowerCase();
  return agents.find((agent) => agent.title?.trim().toLowerCase() === title);
}

/** The bot to show as chief before a person saves one. Never used to write a role. */
export function shownChief<T extends { name: string; title?: string | undefined }>(
  agents: readonly T[],
): T | undefined {
  const names = ["chief", COMPANY_BOTS.chief.name.toLowerCase()];
  return defaultChief(agents) ?? agents.find((agent) => names.includes(agent.name.trim().toLowerCase()));
}

export function companyBotInput(role: SlpcRole, teamName = ""): CreateAgentInput {
  const bot = COMPANY_BOTS[role];
  const name =
    role === "supervisor" || role === "chief"
      ? bot.name
      : `${Array.from(teamName).slice(0, 60).join("")} ${bot.name}`.trim();
  return newAgentInput(
    { ...bot, name, title: bot.name, avatarSeed: crypto.randomUUID(), avatarHue: null },
    false,
    true,
  );
}

export function slpcCompanyGoalMessage(
  goal: { title: string; description: string },
  departments: readonly { id: string; name: string }[],
): string {
  return [
    `New company goal: ${goal.title}`,
    ...(goal.description === "" ? [] : [goal.description]),
    `Give this goal to the Supervisor of these departments with send_message. The Supervisor chooses the department that fits and sends the goal there with slpc_goal. Use more than one department only when the goal needs it. When there is no Supervisor, send it with slpc_goal yourself. Then tell me which department got it.\n${departments.map(({ id, name }) => `- ${name} (channelId ${id})`).join("\n")}`,
  ].join("\n\n");
}

export async function appointCompanyRole(input: {
  agentId: string;
  role: SlpcCompanyRole;
  channels: readonly Channel[];
  exceptChannelId: string;
  roles: (channelId: string) => Promise<readonly SlpcChannelRole[]>;
  save: (channelId: string, draft: ChannelDraft) => Promise<boolean>;
  setRole: (channelId: string, agentId: string, role: SlpcCompanyRole) => Promise<unknown>;
}): Promise<boolean> {
  const missing: string[] = [];
  for (const channel of input.channels) {
    if (channel.id === input.exceptChannelId || channel.archived) continue;
    const roles = await input.roles(channel.id);
    if (!roles.some((entry) => input.role === "chief" || entry.role !== "chief")) continue;
    if (!roles.some((entry) => entry.role === input.role)) missing.push(channel.id);
    if (channel.members.some((member) => member.agentId === input.agentId)) continue;
    const draft = channelDraftOf(channel);
    toggleChannelMember(draft, input.agentId, true);
    if (!(await input.save(channel.id, draft))) return false;
  }
  for (const channelId of missing) await input.setRole(channelId, input.agentId, input.role);
  return true;
}
