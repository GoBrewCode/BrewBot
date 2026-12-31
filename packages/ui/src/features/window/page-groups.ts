export type PageGroupPage = "slpcBoard" | "tasks" | "dashboard" | "library" | "schedule" | "workflows" | "openFactory";
export type PageGroupEntry = "slpcBoard" | "dashboard" | "schedule" | "workflows";

export const PAGE_GROUPS: Record<PageGroupEntry, readonly PageGroupPage[]> = {
  slpcBoard: ["slpcBoard", "tasks"],
  dashboard: ["dashboard", "library"],
  schedule: ["schedule"],
  workflows: ["workflows"],
};

export function pageGroupOf(page: string | null): readonly PageGroupPage[] {
  return Object.values(PAGE_GROUPS).find((members) => members.some((member) => member === page)) ?? [];
}

export function railEntryOf(page: string | null): string | null {
  const entry = Object.entries(PAGE_GROUPS).find(([, members]) => members.some((member) => member === page));
  return entry?.[0] ?? page;
}

export function pageGroupTabsFor(page: string | null, available: (member: PageGroupPage) => boolean): PageGroupPage[] {
  const members = pageGroupOf(page).filter(available);
  return members.length > 1 ? members : [];
}
