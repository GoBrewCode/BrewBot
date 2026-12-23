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
    githubUrl: null,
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
    githubUrl: null,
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
    onRetryRoles: vi.fn(),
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

  it("R-SW-07 each plugin shows one summary line with its installed, failed and waiting bots", () => {
    open();
    expect(screen.getByText("1 installed, 1 failed, 1 waiting")).toBeTruthy();
  });

  it("R-SW-07 with 100 bots the failed bots stay listed and the full list sits behind a disclosure", () => {
    const memberIds = Array.from({ length: 100 }, (_, index) => `bot-${index + 1}`);
    const agents = memberIds
      .slice(0, 99)
      .map((agentId, index) =>
        index === 98
          ? { agentId, pluginId: WRITING, state: "failed" as const, error: "Busy." }
          : { agentId, pluginId: WRITING, state: "installed" as const, error: null },
      );
    open({ memberIds, installed: [{ ...WRITING_VIEW, agents }] });
    expect(screen.getByText("98 installed, 1 failed, 1 waiting")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Retry bot-99" })).toBeTruthy();
    const disclosure = document.querySelector("details.group-plugin-all");
    expect(disclosure?.querySelector("summary")?.textContent).toBe("Show all bots");
    expect(disclosure?.querySelectorAll("li")).toHaveLength(100);
  });

  it("R-SW-07 Add plugin lists only plugins not installed, searches them, and installs the chosen one", async () => {
    const props = open();
    fireEvent.click(screen.getByRole("button", { name: "Add plugin" }));
    expect(await screen.findByRole("button", { name: /Demo research pack/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Demo writing pack/ })).toBeNull();
    fireEvent.input(screen.getByRole("searchbox", { name: "Search plugins" }), { target: { value: "nothing" } });
    expect(screen.getByText("Every plugin is already installed.")).toBeTruthy();
    fireEvent.input(screen.getByRole("searchbox", { name: "Search plugins" }), { target: { value: "research" } });
    fireEvent.click(await screen.findByRole("button", { name: /Demo research pack/ }));
    expect(props.onInstall).toHaveBeenCalledWith(RESEARCH);
  });

  it("R-SW-07 Add plugin says so when every plugin is already installed", async () => {
    open({
      installed: [WRITING_VIEW, { ...WRITING_VIEW, pluginId: RESEARCH, name: "Demo research pack", agents: [] }],
    });
    fireEvent.click(screen.getByRole("button", { name: "Add plugin" }));
    expect(await screen.findByText("Every plugin is already installed.")).toBeTruthy();
  });

  it("R-SW-07 a failed SLPC role step shows the reason and Retry sends the failed roles again", () => {
    const roles = [{ agentId: "bot-lead", role: "lead" as const }];
    const props = open({
      installed: [],
      pending: [{ pluginId: "slpc-roles", name: "SLPC team", error: "Role busy.", roles }],
    });
    expect(screen.getByText("SLPC roles could not be set: Role busy.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(props.onRetryRoles).toHaveBeenCalledWith(roles);
    expect(props.onInstall).not.toHaveBeenCalled();
  });
});

describe("R-SW-05 add a plugin from a link or folder in a group", () => {
  it("R-SW-05 offers Add from GitHub or folder when the group can add plugins", () => {
    const onAddNew = vi.fn();
    open({ onAddNew });
    fireEvent.click(screen.getByRole("button", { name: "Add from GitHub or folder" }));
    expect(onAddNew).toHaveBeenCalledTimes(1);
  });

  it("R-SW-05 hides Add from GitHub or folder without a handler", () => {
    open();
    expect(screen.queryByRole("button", { name: "Add from GitHub or folder" })).toBeNull();
  });
});
