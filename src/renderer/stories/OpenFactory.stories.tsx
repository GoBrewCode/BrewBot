import { type OpenFactoryRunView, OpenFactoryView } from "@brewbot/ui/features/openfactory/OpenFactoryView";
import type { OpenFactoryReport, OpenFactoryRow } from "@brewbot/ui/features/openfactory/openfactory-model";
import { TextProvider } from "@brewbot/ui/text";
import type { Meta, StoryObj } from "storybook-solidjs-vite";

const meta = {
  title: "OpenFactory/Agent factory page",
  parameters: { layout: "fullscreen" },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

function row(id: string, station: string, title: string, state: OpenFactoryRow["state"], own = false): OpenFactoryRow {
  return {
    id,
    station,
    title,
    state,
    evidence:
      state === "pass"
        ? [{ what: "A second agent reviews each change.", file: "AGENTS.md", line: 62 }]
        : [{ what: "Weekly flaky-test task in the owner's account." }],
    ...(own ? { own: true } : {}),
  };
}

const DEMO_REPORT: OpenFactoryReport = {
  rows: [
    row("upkeep", "find", "Upkeep runs on a schedule and finds its own work", "ask"),
    row("tools", "find", "The agent sees what the team sees", "ask"),
    row("principles", "build", "Product, design and security principles are in the repo", "pass"),
    row("instructions", "build", "The instructions are true, and give goals", "fail"),
    row("safety", "build", "Safe actions run without a click, risky ones stop", "fail"),
    row("fresh-copy", "build", "A fresh copy installs and passes", "pass"),
    row("self-check", "check", "The agent can test its own work from end to end", "pass"),
    row("second-review", "check", "A second agent reviews every change", "pass"),
    row("merge", "ship", "An agent follows a change to the end, and people's rules decide the merge", "pass"),
    { ...row("seo-copy", "ship", "SEO copy follows the style guide", "pass", true), own: true },
  ],
  findings: [
    {
      row: "instructions",
      level: "problem",
      id: "stale-paths",
      message: "AGENTS.md names 8 skill paths that the repo no longer has.",
    },
    {
      row: "instructions",
      level: "missing",
      id: "no-design",
      message: "No page or heading for: design. A heading with that word in AGENTS.md is enough.",
    },
    {
      row: "safety",
      level: "missing",
      id: "no-stops",
      message: 'No heading like "Ask first" in the instructions, and no agent\'s own settings that stop anything.',
    },
    {
      row: "tools",
      level: "ask",
      id: "no-tools",
      message: "No tool is connected in the repo. Ones connected in a person's account don't show here.",
    },
    {
      row: "self-check",
      level: "info",
      id: "check-not-run",
      message: "The audit ran no check, so it can't tell whether this one uses the program.",
      file: "AGENTS.md",
      line: 81,
    },
  ],
  met: 6,
  onWord: 1,
  meets: false,
  tool: "1.30.0",
  departments: [
    {
      id: "seo",
      title: "SEO team",
      rows: [
        row("upkeep", "find", "Upkeep runs on a schedule and finds its own work", "pass"),
        row("tools", "find", "The agent sees what the team sees", "fail"),
      ],
      findings: [{ row: "tools", level: "missing", id: "no-tools", message: "No tool is connected in the repo." }],
      met: 1,
      onWord: 0,
      meets: false,
    },
  ],
  standardWithout: [],
};

function run(runId: number, report: OpenFactoryReport): OpenFactoryRunView {
  return { runId, folder: "/Users/demo/brewbot-main", ranAt: "2026-12-30T14:22:00.000Z", report };
}

const HISTORY = [run(12, DEMO_REPORT), run(11, DEMO_REPORT), run(10, { ...DEMO_REPORT, meets: true, met: 9 })];

function FactoryStory(props: { runs: readonly OpenFactoryRunView[]; selected: OpenFactoryRunView | null }) {
  return (
    <TextProvider locale="en">
      <div style={{ height: "100vh" }}>
        <OpenFactoryView
          runs={props.runs}
          selected={props.selected}
          canRun
          onRun={() => undefined}
          onSelectRun={() => undefined}
          runLabel={(ranAt) => new Date(ranAt).toLocaleString("en", { dateStyle: "medium", timeStyle: "short" })}
        />
      </div>
    </TextProvider>
  );
}

export const WithGaps: Story = {
  render: () => <FactoryStory runs={HISTORY} selected={HISTORY[0] ?? null} />,
};

export const Meets: Story = {
  render: () => <FactoryStory runs={HISTORY} selected={HISTORY[2] ?? null} />,
};

export const Empty: Story = {
  render: () => <FactoryStory runs={[]} selected={null} />,
};
