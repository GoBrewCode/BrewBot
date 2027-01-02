import type { ProjectReview, ProjectReviewFile } from "@brewbot/contracts/ipc";
import {
  FactoryReviewView,
  type FactoryReviewViewProps,
  type ReviewBot,
} from "@brewbot/ui/features/factory/review/FactoryReviewView";
import { fn } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";

const bots: ReviewBot[] = [
  { id: "builder", name: "Builder", avatarUrl: null },
  { id: "launch", name: "Launch", avatarUrl: null },
];

const webhookPatch = [
  "@@ -1,4 +1,11 @@",
  " export async function sendWebhook(event: Event) {",
  "-  await http.post(url, event);",
  "+  return retry(() => http.post(url, event), { attempts: 3 });",
  " }",
  "+",
  "+export function retry<T>(run: () => Promise<T>, opts: RetryOpts) {",
  "+  return backoff(run, opts.attempts);",
  "+}",
].join("\n");

const file = (overrides: Partial<ProjectReviewFile> & Pick<ProjectReviewFile, "path">): ProjectReviewFile => ({
  oldPath: null,
  kind: "modified",
  added: 0,
  removed: 0,
  binary: false,
  tooLarge: false,
  patch: "",
  ...overrides,
});

const review: ProjectReview = {
  channelId: "project-brewbot",
  itemId: 15,
  title: "Webhook retries",
  agentId: "builder",
  branch: "task/15-webhook",
  mainBranch: "main",
  headSha: "a1f3c2e9d0b7",
  hasRemote: true,
  conflictFiles: [],
  tests: { state: "passed", log: null },
  reviewerAgentId: "launch",
  comments: ["retry.ts: backoff has no max delay, add a cap", "webhook.test.ts: 3 attempts covered, ok"],
  criteria: [
    { text: "R-01", met: true, evidence: "webhook.test.ts" },
    { text: "R-02", met: true, evidence: "retry test 3 of 3" },
  ],
  files: [
    file({ path: "webhook.ts", added: 90, removed: 1, patch: webhookPatch }),
    file({ path: "webhook.test.ts", added: 52 }),
    file({ path: "retry.ts", removed: 43 }),
    file({ path: "README.md", added: 19 }),
  ],
  commits: [
    {
      sha: "a1f3c2e9d0b7",
      title: "Add retry wrapper",
      time: "2027-01-01T10:20:00Z",
      added: 80,
      removed: 10,
      byPerson: false,
    },
    {
      sha: "9b07d4c1e2aa",
      title: "Webhook test",
      time: "2027-01-01T10:12:00Z",
      added: 52,
      removed: 0,
      byPerson: false,
    },
    {
      sha: "5c2e0aa7f311",
      title: "Update README",
      time: "2027-01-01T09:58:00Z",
      added: 19,
      removed: 0,
      byPerson: false,
    },
  ],
  tokens: 82000,
  costUsd: 0.41,
  blocked: null,
  error: null,
  copyKept: false,
};

const largePatch = Array.from({ length: 5000 }, (_, index) =>
  index % 2 === 0 ? `+  const value${index} = compute(${index});` : `-  const legacy${index} = old(${index});`,
).join("\n");

function ReviewOverlay(props: FactoryReviewViewProps) {
  return (
    <div style={{ position: "fixed", inset: "0", background: "rgba(19, 15, 30, 0.55)" }}>
      <div style={{ position: "absolute", inset: "clamp(10px, 3vw, 24px)" }}>
        <FactoryReviewView {...props} />
      </div>
    </div>
  );
}

type Story = StoryObj<typeof meta>;

const meta = {
  title: "Features/Factory/Review",
  component: ReviewOverlay,
  parameters: { layout: "fullscreen", a11y: { test: "error" } },
  args: {
    review,
    bots,
    status: "ready",
    pending: false,
    onBack: fn(),
    onRetry: fn(),
    onApprove: fn(),
    onSendBack: fn(),
    onOpenExternal: fn(),
  },
} satisfies Meta<typeof ReviewOverlay>;
export default meta;

export const WithData: Story = {};

export const Sending: Story = { args: { pending: true } };

export const Conflict: Story = {
  args: {
    review: {
      ...review,
      conflictFiles: ["webhook.ts", "retry.ts"],
      error: "The task conflicts with the latest main branch. webhook.ts, retry.ts",
    },
  },
};

export const NoRemote: Story = { args: { review: { ...review, hasRemote: false } } };

export const NoCommits: Story = {
  args: { review: { ...review, commits: [], files: [], tests: { state: "none", log: null } } },
};

export const KeptCopy: Story = {
  args: {
    review: {
      ...review,
      blocked: "This task is not waiting for your approval.",
      copyKept: true,
      error: "BrewBot kept the work copy of this task. The task has uncommitted changes.",
    },
    copyBytes: 48_234_496,
  },
};

export const Blocked: Story = {
  args: {
    review: {
      ...review,
      hasRemote: false,
      tests: { state: "failed", log: "retry.test.ts: expected 3 attempts, got 2" },
      conflictFiles: ["webhook.ts"],
      blocked: "Branch main moved while this task ran.",
    },
  },
};

export const NoTests: Story = {
  args: {
    review: {
      ...review,
      hasRemote: false,
      tests: { state: "none", log: null },
      conflictFiles: null,
      reviewerAgentId: null,
      tokens: null,
      costUsd: null,
    },
  },
};

export const Empty: Story = {
  args: {
    review: { ...review, files: [], commits: [], comments: [], criteria: [], tokens: null, costUsd: null },
  },
};

const rememberedDraft = {
  reason: "Add a test for the fee function.",
  rule: "Always write a test for the fee function.",
};

export const SendBackRemembered: Story = { args: { sendBackDraft: rememberedDraft } };

export const SendBackRuleTooLong: Story = {
  args: {
    sendBackDraft: {
      ...rememberedDraft,
      rule: "x".repeat(501),
      error: "Shorten the rule to 500 characters. It is not cut for you.",
    },
  },
};

export const SendBackSaveFails: Story = {
  args: {
    sendBackDraft: { ...rememberedDraft, error: "The channel could not be saved." },
  },
};

export const Loading: Story = { args: { review: null, status: "loading" } };

export const Failed: Story = { args: { review: null, status: "error" } };

export const ManyLines: Story = {
  args: {
    review: {
      ...review,
      files: [
        file({ path: "big-generated.ts", added: 2500, removed: 2500, patch: largePatch }),
        file({ path: "logo.png", binary: true }),
        file({ path: "dump.sql", tooLarge: true }),
      ],
    },
  },
};
