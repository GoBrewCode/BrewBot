import { Button, buttonVariants, ItemActions, ItemGroup, Plus } from "@brewbot/ui";
import {
  SettingsField,
  SettingsPanel,
  SettingsPanelContent,
  SettingsPanelHeader,
} from "@brewbot/ui/components/SettingsPanel";
import { ChannelMemberRow } from "@brewbot/ui/features/channels/ChannelMemberRow";
import { SlpcRoleSelect } from "@brewbot/ui/features/slpc-board/SlpcRoleSelect";
import { createSignal } from "solid-js";
import { fn } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { saveSidePanelWidth } from "../src/components/side-panel-width";
import { STORY_AGENTS } from "./fixtures";

type StoryRole = "supervisor" | "chief" | "lead" | "peer" | "qc";

const ROLE_LABELS: Record<StoryRole, string> = {
  supervisor: "Supervisor",
  chief: "Chief of staff",
  lead: "Lead",
  peer: "Peer",
  qc: "QC",
};
const ROLE_CYCLE: readonly (StoryRole | null)[] = [null, "lead", "peer", null, "qc", "supervisor"];

function labelFor(role: StoryRole | null): string | undefined {
  return role === null ? undefined : ROLE_LABELS[role];
}

function storyMembers(count: number) {
  return Array.from({ length: count }, (_, index) => {
    const base = STORY_AGENTS[index % STORY_AGENTS.length];
    if (!base) throw new Error("No story agents to build members from.");
    return {
      agent: { ...base, id: `story-member-${index}`, name: `Member ${index + 1}` },
      role: ROLE_CYCLE[index % ROLE_CYCLE.length] ?? null,
    };
  });
}

function MembersPanel(props: { count: number }) {
  const [roles, setRoles] = createSignal<Record<string, StoryRole | null>>(
    Object.fromEntries(storyMembers(props.count).map((entry) => [entry.agent.id, entry.role])),
  );
  return (
    <main class="conversation-panel agent-memories-story-stage" style="--settings-panel-width: 296px">
      <SettingsPanel
        onResizeEnd={saveSidePanelWidth}
        id="channel-editor-roles"
        label="Channel panel"
        width={296}
        maxWidth={640}
        onResize={fn()}
      >
        <SettingsPanelHeader title="Channel settings" onClose={fn()} closeLabel="Close channel panel" />
        <SettingsPanelContent>
          <div class="channel-editor">
            <SettingsField label="Name">
              <span>Project Falcon</span>
            </SettingsField>
            <section class="channel-members" aria-label="Members">
              <h3 class="channel-members-title">Members</h3>
              <ItemGroup class="channel-member-list">
                {storyMembers(props.count).map((entry) => {
                  const role = () => roles()[entry.agent.id] ?? null;
                  return (
                    <ChannelMemberRow
                      agent={entry.agent}
                      fallbackName={entry.agent.name}
                      description={labelFor(role())}
                      actions={
                        <ItemActions>
                          <SlpcRoleSelect
                            agentName={entry.agent.name}
                            value={role()}
                            onChange={(next) => setRoles((current) => ({ ...current, [entry.agent.id]: next }))}
                          />
                          <Button size="xs" variant="destructive" class="channel-member-remove">
                            Remove
                          </Button>
                        </ItemActions>
                      }
                    />
                  );
                })}
                <button type="button" class={buttonVariants({ variant: "ghost", class: "channel-member-add" })}>
                  <Plus aria-hidden="true" />
                  Add member
                </button>
              </ItemGroup>
            </section>
          </div>
        </SettingsPanelContent>
      </SettingsPanel>
    </main>
  );
}

const meta = {
  title: "Channels/Channel editor roles",
  parameters: { layout: "fullscreen" },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const MembersWithRoles: Story = {
  render: () => <MembersPanel count={4} />,
};

export const HundredMembers: Story = {
  render: () => <MembersPanel count={100} />,
};
