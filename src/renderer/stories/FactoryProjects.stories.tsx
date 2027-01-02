import type { ProjectOverview, ProjectSummary } from "@brewbot/contracts/ipc";
import { AddProjectDialog } from "@brewbot/ui/features/factory/projects/AddProjectDialog";
import type { NeedsYouActions } from "@brewbot/ui/features/factory/projects/NeedsYouPanel";
import { type ProjectsStatus, ProjectsView } from "@brewbot/ui/features/factory/projects/ProjectsView";
import type { ProjectForm } from "@brewbot/ui/features/factory/projects/projects-model";
import { TextProvider } from "@brewbot/ui/text";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { requireFixture, STORY_AGENTS } from "./fixtures";

const meta = {
  title: "Factory/Agent factory projects",
  parameters: { layout: "fullscreen" },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

function project(channelId: string, name: string, rootPath: string, folderMissing = false): ProjectSummary {
  return {
    channelId,
    name,
    rootPath,
    folderMissing,
    mainBranch: "main",
    doneWhen: null,
    mode: "simple",
    testCommand: null,
    threadLimit: 4,
    models: { light: null, medium: null, heavy: null },
    createdAt: "2027-01-01T00:00:00.000Z",
    updatedAt: "2027-01-01T00:00:00.000Z",
  };
}

const PROJECTS: ProjectSummary[] = [
  project("shop", "shop-web", "/Users/demo/code/shop-web"),
  project("billing", "billing-api", "/Users/demo/code/billing"),
  project("docs", "docs", "/Users/demo/code/docs", true),
];

const NEEDS_ACTIONS: NeedsYouActions = {
  review: () => undefined,
  open: () => undefined,
  resume: async () => undefined,
  openPlan: () => undefined,
  approve: async () => undefined,
};

const OVERVIEWS = new Map<string, ProjectOverview>([
  [
    "shop",
    {
      channelId: "shop",
      agentIds: ["chief", "research"],
      agents: [
        { agentId: "chief", running: 2, needsYou: 1 },
        { agentId: "research", running: 1, needsYou: 1 },
      ],
      leadAgentId: "chief",
      needs: [
        { itemId: 41, title: "Add filter chips", agentId: "chief", step: "ready", reason: null, reviewable: true },
        {
          itemId: 44,
          title: "Sync cart totals",
          agentId: "research",
          step: "stopped",
          reason: "Stopped.",
          reviewable: false,
        },
      ],
      planItems: [
        { itemId: 51, title: "Draft chip layout", updatedAt: "2026-12-23T09:00:00.000Z" },
        { itemId: 52, title: "Wire filter state", updatedAt: "2026-12-23T09:00:00.000Z" },
        { itemId: 53, title: "Add empty state", updatedAt: "2026-12-23T09:00:00.000Z" },
        { itemId: 54, title: "Write tests", updatedAt: "2026-12-23T09:00:00.000Z" },
      ],
      planTotal: 4,
      running: 3,
      needsYou: 2,
      doing: "Add filter chips",
      commitsToday: 12,
      doneToday: 5,
      criteria: { met: 7, total: 9 },
    },
  ],
  [
    "billing",
    {
      channelId: "billing",
      agentIds: ["sales"],
      agents: [{ agentId: "sales", running: 1, needsYou: 1 }],
      leadAgentId: "sales",
      needs: [],
      planItems: [],
      planTotal: 0,
      running: 1,
      needsYou: 1,
      doing: "Webhook signing",
      commitsToday: 3,
      doneToday: 1,
      criteria: { met: 5, total: 9 },
    },
  ],
]);

const overviewOf = (channelId: string) => OVERVIEWS.get(channelId);

const MANY = Array.from({ length: 100 }, (_, index) =>
  project(`p${index}`, `project-${String(index).padStart(3, "0")}`, `/Users/demo/code/project-${index}`),
);

const BOTS = STORY_AGENTS.slice(0, 4);
const MANY_BOTS = Array.from({ length: 20 }, (_, index) => {
  const bot = BOTS[index % BOTS.length] ?? requireFixture(STORY_AGENTS[0], "bot");
  return { ...bot, id: `${bot.id}-${index}`, name: `${bot.name} ${index + 1}` };
});

function ListStory(props: {
  projects: readonly ProjectSummary[];
  status: ProjectsStatus;
  error?: string;
  query?: string;
  lookup?: (id: string) => ProjectOverview | undefined;
  unassigned?: readonly (typeof BOTS)[number][];
}) {
  return (
    <TextProvider locale="en">
      <div style={{ height: "100vh", display: "flex", "flex-direction": "column" }}>
        <ProjectsView
          projects={props.projects}
          status={props.status}
          error={props.error}
          query={props.query ?? ""}
          onQuery={() => undefined}
          needsOnly={false}
          onNeedsOnly={() => undefined}
          overviewOf={props.lookup ?? (() => undefined)}
          agents={BOTS}
          unassigned={props.unassigned ?? []}
          moveBusy={false}
          onMoveBot={() => undefined}
          onOpen={() => undefined}
          onAdd={() => undefined}
          onRetry={() => undefined}
          onReattach={() => undefined}
          needsActions={NEEDS_ACTIONS}
        />
      </div>
    </TextProvider>
  );
}

export const WithProjects: Story = {
  render: () => <ListStory projects={PROJECTS} status="ready" lookup={overviewOf} />,
};

export const WithUnassignedBots: Story = {
  render: () => <ListStory projects={PROJECTS} status="ready" lookup={overviewOf} unassigned={BOTS.slice(0, 2)} />,
};

export const WithoutOverview: Story = {
  render: () => <ListStory projects={PROJECTS} status="ready" />,
};

export const Empty: Story = {
  render: () => <ListStory projects={[]} status="ready" />,
};

export const Loading: Story = {
  render: () => <ListStory projects={[]} status="loading" />,
};

export const Failed: Story = {
  render: () => <ListStory projects={[]} status="error" error="Could not load projects." />,
};

export const NoMatch: Story = {
  render: () => <ListStory projects={PROJECTS} status="ready" query="nothing" />,
};

export const ManyProjects: Story = {
  render: () => <ListStory projects={MANY} status="ready" />,
};

const FORM: ProjectForm = {
  name: "shop-web",
  mainBranch: "main",
  mode: "simple",
  memberAgentIds: [],
  leadAgentId: null,
  keepInstructions: true,
};

const FOLDER = {
  token: "demo",
  path: "/Users/demo/code/shop-web",
  suggestedName: "shop-web",
  git: {
    kind: "git" as const,
    root: "/Users/demo/code/shop-web",
    mainRoot: "/Users/demo/code/shop-web",
    isRoot: true,
    isLinkedWorktree: false,
    defaultBranch: "main",
    hasRemote: true,
    hasCommits: true,
  },
};

function DialogStory(props: {
  step: "init" | "root" | "form" | "bare";
  mode?: "add" | "attach";
  instructions?: string;
  form?: ProjectForm;
  error?: string;
  agents?: readonly (typeof BOTS)[number][];
}) {
  return (
    <TextProvider locale="en">
      <AddProjectDialog
        mode={props.mode ?? "add"}
        instructions={props.instructions}
        folder={FOLDER}
        step={props.step}
        agents={props.agents ?? BOTS}
        form={props.form ?? FORM}
        busy={false}
        error={props.error}
        onForm={() => undefined}
        onInit={() => undefined}
        onUseRoot={() => undefined}
        onSubmit={() => undefined}
        onClose={() => undefined}
      />
    </TextProvider>
  );
}

export const AddProjectForm: Story = {
  render: () => <DialogStory step="form" />,
};

export const AddProjectFilled: Story = {
  render: () => (
    <DialogStory
      step="form"
      form={{ ...FORM, memberAgentIds: [BOTS[0]?.id ?? "", BOTS[1]?.id ?? ""], leadAgentId: BOTS[0]?.id ?? null }}
    />
  ),
};

export const AttachWithInstructions: Story = {
  render: () => (
    <DialogStory
      step="form"
      mode="attach"
      instructions={"Reply in English.\nRun bun test before you finish."}
      form={{ ...FORM, keepInstructions: true }}
    />
  ),
};

export const AddProjectTwentyBots: Story = {
  render: () => <DialogStory step="form" agents={MANY_BOTS} />,
};

export const AddProjectNeedsInit: Story = {
  render: () => <DialogStory step="init" />,
};

export const AddProjectNeedsRoot: Story = {
  render: () => <DialogStory step="root" />,
};

export const AddProjectBare: Story = {
  render: () => <DialogStory step="bare" error="This folder is a bare repository and cannot be used." />,
};
