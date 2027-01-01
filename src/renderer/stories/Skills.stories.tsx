import type { InstalledSkill } from "@brewbot/contracts/ipc";
import type { MarketplaceAgent } from "@brewbot/ui/features/marketplace/marketplace-model";
import { SkillsView } from "@brewbot/ui/features/skills/SkillsView";
import type { SkillsModel } from "@brewbot/ui/features/skills/skills-view-model";
import { TextProvider } from "@brewbot/ui/text";
import { createSignal, createStore, Show } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { AddSkillDialog } from "../src/features/skills/AddSkillDialog";

const meta = {
  title: "Skills/Skills page",
  parameters: { layout: "fullscreen" },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

type SkillRead = "idle" | "loading" | "loaded" | "failed";

const AGENTS: MarketplaceAgent[] = [
  { id: "ana", name: "Ana", title: "", avatarSeed: "ana", avatarHue: 215, avatarUrl: null },
  { id: "ben", name: "Ben", title: "", avatarSeed: "ben", avatarHue: 30, avatarUrl: null },
  { id: "cy", name: "Cy", title: "", avatarSeed: "cy", avatarHue: 320, avatarUrl: null },
];

function skill(skillId: string, name: string, description: string, enabled = true): InstalledSkill {
  return {
    skillId,
    slug: skillId,
    name,
    description,
    installedVersion: 1,
    availableVersion: 1,
    state: "installed",
    enabled,
    origin: "marketplace",
  };
}

const START: Record<string, InstalledSkill[]> = {
  ana: [skill("notes", "Notes", "Keeps meeting notes"), skill("mail", "Mail", "Drafts replies", false)],
  ben: [skill("notes", "Notes", "Keeps meeting notes"), skill("web", "Web", "Reads public pages")],
  cy: [],
};

function demoModel(reads: Record<string, SkillRead>, start: Record<string, InstalledSkill[]> = START): SkillsModel {
  const [skills, setSkills] = createStore<Record<string, InstalledSkill[]>>(structuredClone(start));
  const list = (agentId: string) => skills[agentId] ?? [];
  const update = (agentId: string, change: (items: InstalledSkill[]) => InstalledSkill[]) =>
    setSkills((draft) => {
      draft[agentId] = change(draft[agentId] ?? []);
    });
  return {
    agents: () => AGENTS,
    installedSkill: (agentId, skillId) => list(agentId).find((item) => item.skillId === skillId),
    installedSkills: (agentId) => list(agentId),
    skillRead: (agentId) => reads[agentId] ?? "loaded",
    skillBusy: () => false,
    setSkillEnabled: async (agentId, skillId, on) =>
      update(agentId, (items) => items.map((item) => (item.skillId === skillId ? { ...item, enabled: on } : item))),
    changeSkill: async (ref, change) => {
      for (const agentId of change.remove) update(agentId, (items) => items.filter((item) => item.skillId !== ref.id));
      for (const agentId of change.add)
        if (!list(agentId).some((item) => item.skillId === ref.id))
          update(agentId, (items) => [...items, skill(ref.id, ref.name, "Added from the library")]);
    },
    readSkills: () => undefined,
    error: () => null,
    notice: () => "",
    clearError: () => undefined,
    librarySkills: () => [{ id: "calendar", name: "Calendar", description: "Reads the calendar", agentIds: [] }],
    deleteLibrarySkills: async () => true,
  };
}

function SkillsStory(props: { model: SkillsModel; bot?: string | null; addOpen?: boolean }) {
  const [botId, setBotId] = createSignal<string | null>(props.bot ?? null);
  return (
    <TextProvider locale="en">
      <div style={{ height: "100vh", display: "flex", "flex-direction": "column" }}>
        <SkillsView
          model={props.model}
          botId={botId()}
          onBotChange={setBotId}
          onBack={() => undefined}
          onAdd={() => undefined}
        />
        <Show when={props.addOpen}>
          <AddSkillDialog
            model={props.model}
            serverId={undefined}
            initialBotId="ana"
            onDone={() => undefined}
            onCancel={() => undefined}
          />
        </Show>
      </div>
    </TextProvider>
  );
}

export const AllSkills: Story = {
  render: () => <SkillsStory model={demoModel({})} />,
};

export const OneBot: Story = {
  render: () => <SkillsStory model={demoModel({})} bot="ana" />,
};

export const EmptyBot: Story = {
  render: () => <SkillsStory model={demoModel({})} bot="cy" />,
};

export const AddDialog: Story = {
  render: () => <SkillsStory model={demoModel({})} bot="ana" addOpen />,
};

export const Loading: Story = {
  render: () => <SkillsStory model={demoModel({ ana: "loading", ben: "loading", cy: "loading" })} />,
};

export const LoadFailed: Story = {
  render: () => <SkillsStory model={demoModel({ ana: "loaded", ben: "failed", cy: "loaded" })} />,
};

export const NoBots: Story = {
  render: () => (
    <TextProvider locale="en">
      <SkillsView
        model={{ ...demoModel({}), agents: () => [] }}
        botId={null}
        onBotChange={() => undefined}
        onBack={() => undefined}
        onAdd={() => undefined}
      />
    </TextProvider>
  ),
};
