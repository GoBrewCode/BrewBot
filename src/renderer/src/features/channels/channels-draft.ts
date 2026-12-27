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
    icon: channel.icon && { ...channel.icon },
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

const NAMED_ROLE = /^(supervisor|ceo|chief of staff|lead|peer|qc)\b/;
const ROLE_ALIAS: Readonly<Record<string, string>> = { ceo: "supervisor", "chief of staff": "chief" };

function namedSlpcRole(name: string): string | undefined {
  const found = NAMED_ROLE.exec(name.trim().toLowerCase())?.[1];
  return found === undefined ? undefined : (ROLE_ALIAS[found] ?? found);
}

export function slpcRolesOf(
  members: readonly { id: string; name: string }[],
  chosen: Readonly<Record<string, SlpcRole | "none">>,
  company: { supervisor: string | null; chief: string | null },
): Record<string, SlpcRole | "none"> {
  const open = members.filter((member) => chosen[member.id] === undefined);
  const chosenHolder = (role: SlpcRole) => members.find((member) => chosen[member.id] === role)?.id;
  const named = (role: SlpcRole) => open.find((member) => namedSlpcRole(member.name) === role)?.id;
  const companyHolder = (role: "supervisor" | "chief") =>
    chosenHolder(role) ??
    (company[role] === null ? named(role) : open.find((member) => member.id === company[role])?.id);
  const supervisor = companyHolder("supervisor");
  const chief = companyHolder("chief");
  const free = open.filter((member) => member.id !== supervisor && member.id !== chief);
  const lead =
    chosenHolder("lead") ??
    free.find((member) => namedSlpcRole(member.name) === "lead")?.id ??
    free.find((member) => namedSlpcRole(member.name) === undefined)?.id ??
    free[0]?.id;
  return Object.fromEntries(
    members.map((member): [string, SlpcRole | "none"] => {
      if (member.id === supervisor) return [member.id, "supervisor"];
      if (member.id === chief) return [member.id, "chief"];
      if (member.id === lead) return [member.id, "lead"];
      const role = chosen[member.id] ?? namedSlpcRole(member.name);
      return [member.id, role === "qc" || role === "none" ? role : "peer"];
    }),
  );
}
