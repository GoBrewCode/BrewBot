import type { InstalledSkill } from "@brewbot/contracts/ipc";
import { cleanup, fireEvent, render, screen, waitFor } from "@solidjs/testing-library";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AgentSkillsModal } from "./AgentSkillsModal";

vi.mock("../plugins/plugins-port", () => ({
  desktopPluginsHost: () => ({
    agentSkills: async () => [],
    list: async () => [],
    onChanged: () => () => undefined,
  }),
}));

afterEach(cleanup);

const OWN: InstalledSkill = {
  skillId: "own-notes",
  slug: "own-notes",
  name: "own-notes",
  installedVersion: 1,
  availableVersion: 1,
  state: "installed",
  enabled: true,
  origin: "marketplace",
};

const PLUGIN_SKILL: InstalledSkill = {
  ...OWN,
  skillId: "plugin:plugin-writing:demo-draft",
  slug: "demo-draft",
  name: "demo-draft",
  origin: "local",
};

function open(skills: InstalledSkill[]) {
  const calls = {
    listInstalled: vi.fn(async () => skills),
    install: vi.fn(),
    uninstall: vi.fn(async (_input: { agentId: string; skillId: string }) => undefined),
    setEnabled: vi.fn(),
  };
  render(() =>
    AgentSkillsModal({
      agentId: "bot-lead",
      agentName: "Lead bot",
      agentProvider: "codex",
      open: true,
      onOpenChange: vi.fn(),
      onCountChange: vi.fn(),
      skillsMode: "mutable",
      calls,
      catalog: null,
    }),
  );
  return calls;
}

describe("R-SW-18 bot skills modal", () => {
  it("R-SW-18 a bot's own skill keeps its Remove action and removes that skill only", async () => {
    const calls = open([OWN, PLUGIN_SKILL]);
    const more = await screen.findByRole("button", { name: "More for own-notes" });
    fireEvent.pointerDown(more, { button: 0, ctrlKey: false });
    const uninstall = await screen.findByRole("menuitem", { name: "Uninstall" });
    fireEvent.keyDown(uninstall, { key: "Enter" });
    expect(await screen.findByText("Remove this skill?")).toBeTruthy();
    fireEvent.click(await screen.findByRole("button", { name: "Remove skill" }));
    await waitFor(() => expect(calls.uninstall).toHaveBeenCalledTimes(1));
    expect(calls.uninstall.mock.calls[0]?.[0]).toMatchObject({ agentId: "bot-lead", skillId: "own-notes" });
  });

  it("R-SW-18 a plugin skill on the bot page has no Uninstall action of its own", async () => {
    open([PLUGIN_SKILL]);
    await screen.findByText("From plugins");
    expect(screen.queryByRole("button", { name: "More for demo-draft" })).toBeNull();
  });
});
