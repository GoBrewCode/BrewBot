import type { ProjectSection } from "@brewbot/ui/features/factory/project/FactoryProjectView";

export function createSectionMemory() {
  const sections = new Map<string, ProjectSection>();
  return {
    of: (channelId: string): ProjectSection => sections.get(channelId) ?? "work",
    set: (channelId: string, section: ProjectSection) => {
      sections.set(channelId, section);
    },
  };
}
