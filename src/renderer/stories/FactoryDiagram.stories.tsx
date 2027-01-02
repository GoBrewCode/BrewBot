import type { ProjectOverview, ProjectSummary } from "@brewbot/contracts/ipc";
import type { AgentProfile } from "@brewbot/ui/data";
import { type SlpcDepartment, SlpcOrgChart } from "@brewbot/ui/features/slpc-board/SlpcOrgChart";
import type { SlpcOrgPoint } from "@brewbot/ui/features/slpc-board/slpc-org-drag";
import { createSignal } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { FactoryDiagram, type FactoryDiagramProps } from "../src/features/factory/diagram/FactoryDiagram";
import { STORY_AGENTS } from "./fixtures";

const meta = {
  title: "Factory/Diagram",
  parameters: { layout: "fullscreen", a11y: { test: "error" } },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const NAMES = [
  "Chief",
  "Builder",
  "Research",
  "Launch",
  "Ops",
  "Sage",
  "Writer",
  "Pip",
  "Moss",
  "Nova",
  "Vega",
  "Echo",
];
const BOTS: AgentProfile[] = Array.from({ length: 50 }, (_, index) => {
  const base = STORY_AGENTS[index % STORY_AGENTS.length];
  if (base === undefined) throw new Error("STORY_AGENTS is empty");
  return {
    ...base,
    id: `bot-${index}`,
    name: index < NAMES.length ? (NAMES[index] ?? base.name) : `${base.name} ${index}`,
  };
});
const bot = (index: number) => BOTS[index]?.id ?? "";
const CHIEF_ID = bot(0);

function project(channelId: string, name: string, mode: ProjectSummary["mode"]): ProjectSummary {
  return {
    channelId,
    name,
    rootPath: `/mock/${name}`,
    folderMissing: false,
    mainBranch: "main",
    mode,
    testCommand: null,
    doneWhen: null,
    threadLimit: 4,
    models: { light: null, medium: null, heavy: null },
    createdAt: "2027-01-01T00:00:00.000Z",
    updatedAt: "2027-01-01T00:00:00.000Z",
  };
}

function overview(
  channelId: string,
  agentIds: string[],
  leadAgentId: string | null,
  running: number,
  needsYou: number,
): ProjectOverview {
  return {
    channelId,
    agentIds,
    leadAgentId,
    running,
    needsYou,
    agents: agentIds.map((agentId, index) => ({
      agentId,
      running: index < running ? 1 : 0,
      needsYou: index < needsYou ? 1 : 0,
    })),
    needs: [],
    planItems: [],
    planTotal: 0,
    doing: null,
    commitsToday: null,
    doneToday: 1,
    criteria: null,
  };
}

const PROJECTS: ProjectSummary[] = [
  project("shop-web", "shop-web", "slpc"),
  project("billing-api", "billing-api", "slpc"),
  project("docs", "docs", "simple"),
];
const OVERVIEWS: ProjectOverview[] = [
  { ...overview("shop-web", [bot(1), bot(2), bot(3)], bot(1), 3, 2), criteria: { met: 7, total: 9 } },
  overview("billing-api", [bot(4), bot(5), bot(6)], bot(5), 1, 1),
  overview("docs", [bot(7), bot(8), bot(9)], bot(7), 0, 0),
];
const SUPERVISORS: Record<string, string> = { "shop-web": bot(10), "billing-api": bot(11) };

const TEN_PROJECTS: ProjectSummary[] = Array.from({ length: 10 }, (_, index) =>
  project(`room-${index}`, `project-${index + 1}`, index % 2 === 0 ? "slpc" : "simple"),
);
const TEN_OVERVIEWS: ProjectOverview[] = TEN_PROJECTS.map((entry, index) => {
  const start = 1 + ((index * 5) % 45);
  const ids = [0, 1, 2, 3, 4].map((offset) => bot(start + offset));
  return overview(entry.channelId, ids, ids[0] ?? null, index % 4, index % 3);
});

const noop = () => {};
function props(overrides: Partial<FactoryDiagramProps> = {}): FactoryDiagramProps {
  return {
    state: "ready",
    projects: PROJECTS,
    overviews: OVERVIEWS,
    bots: BOTS,
    chiefId: CHIEF_ID,
    supervisorIds: SUPERVISORS,
    onSetRole: noop,
    onSetCompany: noop,
    onOpenProject: noop,
    onRetry: noop,
    ...overrides,
  };
}

export const WithProjects: Story = { render: () => <FactoryDiagram {...props()} /> };
export const OneProjectFourBots: Story = {
  render: () => {
    const four = BOTS.slice(0, 4);
    return (
      <FactoryDiagram
        {...props({
          projects: [project("one-room", "one-room", "slpc")],
          overviews: [overview("one-room", [bot(0), bot(2), bot(1), bot(3)], bot(0), 1, 1)],
          bots: four,
          chiefId: null,
          supervisorIds: {},
        })}
      />
    );
  },
};
export const EightBotsInRoom: Story = {
  render: () => {
    const ids = BOTS.slice(0, 8).map((entry) => entry.id);
    return (
      <FactoryDiagram
        {...props({
          projects: [project("eight-room", "eight-room", "slpc")],
          overviews: [overview("eight-room", ids, ids[0] ?? null, 2, 1)],
          bots: BOTS.slice(0, 8),
          chiefId: null,
          supervisorIds: {},
        })}
      />
    );
  },
};
export const EmptyRoom: Story = {
  render: () => (
    <FactoryDiagram
      {...props({
        projects: [project("empty-room", "empty-room", "slpc")],
        overviews: [overview("empty-room", [], null, 0, 0)],
        bots: [],
        chiefId: null,
        supervisorIds: {},
      })}
    />
  ),
};
export const OneProject: Story = {
  render: () => <FactoryDiagram {...props({ projects: PROJECTS.slice(0, 1), overviews: OVERVIEWS.slice(0, 1) })} />,
};
const POSITIONS_KEY = "factory-diagram-story-positions";
const memberships: { channelId: string; agentId: string; member: boolean }[] = [];
Object.assign(window, { factoryMembership: memberships });
export const WithSavedPositions: Story = {
  render: () => {
    const [positions, setPositions] = createSignal<Record<string, SlpcOrgPoint>>(
      JSON.parse(localStorage.getItem(POSITIONS_KEY) ?? "{}"),
    );
    return (
      <FactoryDiagram
        {...props({
          positions: positions(),
          onPositions: (next) => {
            localStorage.setItem(POSITIONS_KEY, JSON.stringify(next));
            setPositions(next);
          },
          onSetMember: (channelId, agentId, member) => {
            memberships.push({ channelId, agentId, member });
          },
        })}
      />
    );
  },
};
export const Empty: Story = { render: () => <FactoryDiagram {...props({ projects: [], overviews: [] })} /> };
export const Loading: Story = { render: () => <FactoryDiagram {...props({ state: "loading" })} /> };
export const LoadFailed: Story = { render: () => <FactoryDiagram {...props({ state: "error" })} /> };
export const ManyProjects: Story = {
  render: () => <FactoryDiagram {...props({ projects: TEN_PROJECTS, overviews: TEN_OVERVIEWS, supervisorIds: {} })} />,
};

/** The Office chart as it is today, with the same 10 projects and 50 bots, for the speed comparison. */
export const OfficeBaseline: Story = {
  render: () => {
    const departments: SlpcDepartment[] = TEN_PROJECTS.map((entry, index) => {
      const overviewOf = TEN_OVERVIEWS[index];
      return {
        id: entry.channelId,
        name: entry.name,
        mode: entry.mode,
        memberIds: overviewOf?.agentIds ?? [],
        roles: overviewOf?.leadAgentId ? [{ agentId: overviewOf.leadAgentId, role: "lead" }] : [],
      };
    });
    return (
      <SlpcOrgChart departments={departments} chiefId={CHIEF_ID} agents={BOTS} onSetRole={noop} onSetCompany={noop} />
    );
  },
};
