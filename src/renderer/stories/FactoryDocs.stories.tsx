import type { ProjectDocument, WorkspaceImportPreview, WorkspaceImportReport } from "@brewbot/contracts/ipc";
import { DocsSection } from "@brewbot/ui/features/factory/harness/DocsSection";
import { WorkspaceImportDialog } from "@brewbot/ui/features/factory/harness/WorkspaceImportDialog";
import { fn } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";

const documents: ProjectDocument[] = [
  { path: "docs/guide.md", size: 2048 },
  { path: "docs/setup.md", size: 512 },
  { path: "plans/cart.reqs.md", size: 8192 },
  { path: "map/overview.md", size: 4096 },
];

const preview: WorkspaceImportPreview = {
  token: "story",
  projects: [
    { name: "old-shop", items: 3, documents: 4 },
    { name: "old-billing", items: 0, documents: 0 },
  ],
  unassignedItems: 2,
  interventions: 1,
  harness: { status: "read", reason: null, missingTables: [], missingColumns: [] },
  adjustments: [],
  largeFiles: 1,
  truncated: false,
};

const report: WorkspaceImportReport = {
  items: { added: 5, existing: 0 },
  interventions: { added: 1, existing: 0 },
  documents: { added: 3, existing: 1 },
  adjusted: [{ kind: "item", sourceId: 12, field: "state", reason: "state-unknown" }],
  conflicts: ["old-shop/docs/guide.md"],
  skipped: [{ kind: "file", ref: "old-shop/docs/big.md", reason: "over-1-mb" }],
};

const sectionProps = {
  status: "ready" as const,
  documents,
  busy: false,
  onRetry: fn(),
  onAdd: fn(),
  onOpen: fn(),
  onRemove: fn(async () => undefined),
  onImport: fn(),
};

const dialogProps = {
  preview,
  chosen: ["old-shop"],
  includeUnassigned: false,
  busy: false,
  report: null,
  onToggle: fn(),
  onToggleUnassigned: fn(),
  onRun: fn(),
  onClose: fn(),
};

const meta = {
  title: "Factory/Docs",
  component: DocsSection,
  parameters: { layout: "padded" },
  args: sectionProps,
} satisfies Meta<typeof DocsSection>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Filled: Story = {};
export const Empty: Story = { args: { documents: [] } };
export const LoadError: Story = {
  args: { status: "error", error: new Error("The document service is offline.") },
};

export const ImportFilled: StoryObj<typeof WorkspaceImportDialog> = {
  render: () => <WorkspaceImportDialog {...dialogProps} />,
};
export const ImportResultWithConflicts: StoryObj<typeof WorkspaceImportDialog> = {
  render: () => <WorkspaceImportDialog {...dialogProps} report={report} />,
};
export const ImportError: StoryObj<typeof WorkspaceImportDialog> = {
  render: () => (
    <WorkspaceImportDialog
      {...dialogProps}
      chosen={["old-shop"]}
      error={new Error("The import failed. Nothing was changed.")}
    />
  ),
};
