import { PluginAddDialog } from "@brewbot/ui/features/plugins/PluginAddDialog";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { PLUGIN_PREVIEW_DEMO } from "./PluginStoryFixtures";

const meta = {
  title: "Plugins/Add from folder",
  parameters: { layout: "fullscreen" },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const Preview: Story = {
  render: () => (
    <PluginAddDialog
      preview={PLUGIN_PREVIEW_DEMO}
      pending={false}
      error={null}
      onSubmit={() => undefined}
      onCancel={() => undefined}
    />
  ),
};
export const NoUsableSkill: Story = {
  render: () => (
    <PluginAddDialog
      preview={{
        ...PLUGIN_PREVIEW_DEMO,
        skills: PLUGIN_PREVIEW_DEMO.skills.map((skill) => ({ ...skill, problem: "The SKILL.md file has no name." })),
      }}
      pending={false}
      error={null}
      onSubmit={() => undefined}
      onCancel={() => undefined}
    />
  ),
};
export const AddError: Story = {
  render: () => (
    <PluginAddDialog
      preview={PLUGIN_PREVIEW_DEMO}
      pending={false}
      error="The plugin folder changed while it was being added."
      onSubmit={() => undefined}
      onCancel={() => undefined}
    />
  ),
};
export const Adding: Story = {
  render: () => (
    <PluginAddDialog
      preview={PLUGIN_PREVIEW_DEMO}
      pending
      error={null}
      onSubmit={() => undefined}
      onCancel={() => undefined}
    />
  ),
};
