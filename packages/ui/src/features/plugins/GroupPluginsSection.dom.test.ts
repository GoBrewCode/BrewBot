import type { ChannelPluginView, PluginSummary } from "@brewbot/contracts/ipc";
import { cleanup, fireEvent, render, screen } from "@solidjs/testing-library";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GroupPluginsSection, type GroupPluginsSectionProps } from "./GroupPluginsSection";

afterEach(cleanup);

const WRITING = "plugin-writing";
const RESEARCH = "plugin-research";

const LIBRARY: PluginSummary[] = [
  {
    id: WRITING,
    name: "Demo writing pack",
    version: "1.2.0",
    description: "Drafting.",
    revision: 1,
    builtIn: false,
    sourcePath: "/d/w",
    skills: [],
    updatedAt: "2026-12-20T09:00:00.000Z",
  },
  {
    id: RESEARCH,
    name: "Demo research pack",
    version: "0.4.0",
    description: "Notes.",
    revision: 1,
    builtIn: false,
    sourcePath: "/d/r",
    skills: [],
    updatedAt: "2026-12-20T09:00:00.000Z",
  },
];

const WRITING_VIEW: ChannelPluginView = {
  pluginId: WRITING,
  name: "Demo writing pack",
  version: "1.2.0",
  revision: 1,
  installedAt: "2026-12-20T09:00:00.000Z",
  agents: [
    { agentId: "bot-lead", pluginId: WRITING, state: "installed", error: null },
    {
      agentId: "bot-qc",
      pluginId: WRITING,
      state: "failed",
      error: "This agent already has its own skill named demo-draft.",
    },
  ],
};
const INSTALLED: ChannelPluginView[] = [WRITING_VIEW];

function open(overrides: Partial<GroupPluginsSectionProps> = {}) {
  const props: GroupPluginsSectionProps = {
    memberIds: ["bot-lead", "bot-qc", "bot-peer"],
    agentName: (agentId) => agentId,
    installed: INSTALLED,
    library: LIBRARY,
    status: "ready",
    error: null,
    busy: null,
    actionError: null,
    pending: [],
    onReload: vi.fn(),
    onInstall: vi.fn(),
    onUninstall: vi.fn(),
    onRetry: vi.fn(),
    ...overrides,
  };
  render(() => GroupPluginsSection(props));
  return props;
}

describe("R-SW-07 group Plugins section", () => {
  it("R-SW-07 a failed bot shows its reason and Retry retries that bot only", () => {
    const props = open();
    expect(screen.getByText("Failed: This agent already has its own skill named demo-draft.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Retry bot-qc" }));
    expect(props.onRetry).toHaveBeenCalledWith({ pluginId: WRITING, agentId: "bot-qc" });
  });

  it("R-SW-07 a bot with no status yet is shown as waiting", () => {
    open();
    expect(screen.getByText("Waiting")).toBeTruthy();
  });

  it("R-SW-07 Retry all appears when more than one bot failed and retries every bot", () => {
    const failing: ChannelPluginView[] = [
      {
        ...WRITING_VIEW,
        agents: [
          { agentId: "bot-lead", pluginId: WRITING, state: "failed", error: "Busy." },
          { agentId: "bot-qc", pluginId: WRITING, state: "failed", error: "Busy." },
        ],
      },
    ];
    const props = open({ installed: failing });
    fireEvent.click(screen.getByRole("button", { name: "Retry all" }));
    expect(props.onRetry).toHaveBeenCalledWith();
  });

  it("R-SW-07 removing a plugin asks first, then removes it from the group", async () => {
    const props = open();
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(props.onUninstall).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole("button", { name: "Remove from group" }));
    expect(props.onUninstall).toHaveBeenCalledWith(WRITING);
  });

  it("R-SW-07 a plugin whose install failed shows the reason and Retry installs it again", () => {
    const props = open({
      installed: [],
      pending: [{ pluginId: RESEARCH, name: "Demo research pack", error: "Plugin not found." }],
    });
    expect(screen.getByText("Demo research pack could not be installed: Plugin not found.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(props.onInstall).toHaveBeenCalledWith(RESEARCH);
  });

  it("R-SW-07 the section says that skills install per bot, in one sentence", () => {
    open();
    expect(
      screen.getByText(
        "Skills install in the folder of each bot. A bot in two groups gets the plugins of both groups.",
      ),
    ).toBeTruthy();
  });
});
