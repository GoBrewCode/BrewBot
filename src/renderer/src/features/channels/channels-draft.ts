import type { Channel, ChannelDraft, SlpcRole } from "@brewbot/contracts/ipc";

export function emptyChannelDraft(): ChannelDraft {
  return { name: "", title: "", instructions: "", members: [], leadAgentId: null };
}

export function channelDraftOf(channel: Channel): ChannelDraft {
  return {
    name: channel.name,
    title: channel.title,
    instructions: channel.instructions,
    members: channel.members.map((member) => ({ agentId: member.agentId })),
    leadAgentId: channel.leadAgentId,
    isolated: channel.isolated,
    browser: channel.browser,
    icon: channel.icon,
  };
}

export function matchesAgentSearch(agent: { name: string; description: string }, search: string): boolean {
  return `${agent.name} ${agent.description}`.toLowerCase().includes(search.toLowerCase());
}

export function toggleChannelMember(draft: ChannelDraft, agentId: string, present: boolean): void {
  draft.members = present
    ? [...draft.members.filter((member) => member.agentId !== agentId), { agentId }]
    : draft.members.filter((member) => member.agentId !== agentId);
  if (!draft.leadAgentId || !draft.members.some((member) => member.agentId === draft.leadAgentId))
    draft.leadAgentId = draft.members[0]?.agentId ?? null;
}

const NAMED_ROLE = /^(supervisor|lead|peer|qc)\b/;

function namedSlpcRole(name: string): string | undefined {
  return NAMED_ROLE.exec(name.trim().toLowerCase())?.[1];
}

export function slpcRolesOf(
  members: readonly { id: string; name: string }[],
  chosen: Readonly<Record<string, SlpcRole | "none">>,
  companySupervisorId: string | null,
): Record<string, SlpcRole | "none"> {
  const open = members.filter((member) => chosen[member.id] === undefined);
  const holder = (role: SlpcRole) => members.find((member) => chosen[member.id] === role)?.id;
  const unnamed = open.filter((member) => namedSlpcRole(member.name) === undefined);
  const company = members.find((member) => member.id === companySupervisorId && chosen[member.id] === undefined)?.id;
  const supervisor =
    holder("supervisor") ??
    company ??
    (companySupervisorId === null
      ? (open.find((member) => namedSlpcRole(member.name) === "supervisor")?.id ??
        (members.length > 1 ? unnamed[0]?.id : undefined))
      : undefined);
  const lead =
    holder("lead") ??
    open.find((member) => namedSlpcRole(member.name) === "lead")?.id ??
    unnamed.find((member) => member.id !== supervisor)?.id ??
    open.find((member) => member.id !== supervisor)?.id;
  return Object.fromEntries(
    members.map((member): [string, SlpcRole | "none"] => {
      if (member.id === supervisor) return [member.id, "supervisor"];
      if (member.id === lead) return [member.id, "lead"];
      const role = chosen[member.id] ?? namedSlpcRole(member.name);
      return [member.id, role === "qc" || role === "none" ? role : "peer"];
    }),
  );
}
