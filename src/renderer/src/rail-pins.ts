export type RailPinChoices = Record<string, boolean | undefined>;

const PINNED_BY_DEFAULT: ReadonlySet<string> = new Set(["slpcBoard", "plugins", "dashboard", "schedule"]);

const PINNED_BY_EARLIER_DEFAULT: ReadonlySet<string> = new Set([
  "dashboard",
  "tasks",
  "workflows",
  "library",
  "crm",
  "slpcBoard",
  "plugins",
]);

export function railPinFlags(pages: readonly string[], choices: RailPinChoices): Record<string, boolean> {
  const saved = Object.values(choices).some((value) => value !== undefined);
  const fallback = saved ? PINNED_BY_EARLIER_DEFAULT : PINNED_BY_DEFAULT;
  return Object.fromEntries(pages.map((page) => [page, choices[page] ?? fallback.has(page)]));
}

export function railPinnedPages<P extends string>(pages: readonly P[], choices: RailPinChoices): P[] {
  const flags = railPinFlags(pages, choices);
  return pages.filter((page) => flags[page]);
}

export function railPinsAfterChange(
  pages: readonly string[],
  choices: RailPinChoices,
  page: string,
  pinned: boolean,
): Record<string, boolean> {
  return { ...railPinFlags(pages, choices), [page]: pinned };
}
