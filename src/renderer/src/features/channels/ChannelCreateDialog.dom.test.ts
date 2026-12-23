import { cleanup, fireEvent, render, screen, waitFor } from "@solidjs/testing-library";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { actionToast } from "../../action-toast";
import { ChannelCreateDialog } from "./ChannelCreateDialog";

const fakes = vi.hoisted(() => {
  const LIBRARY = [
    {
      id: "slpc",
      name: "SLPC workflow",
      version: "1.0.0",
      description: "Planning skills.",
      revision: 1,
      builtIn: true,
      sourcePath: null,
      skills: [],
      updatedAt: "2026-12-20T09:00:00.000Z",
    },
  ];
  const agents: { id: string; name: string; description: string }[] = [];
  return {
    LIBRARY,
    agents,
    channels: {
      agents: () => fakes.agents,
      state: { pending: false, error: null, errorReference: null },
      command: vi.fn(),
      closeEditor: vi.fn(),
      editChannel: vi.fn(),
    },
    port: {
      list: vi.fn(),
      install: vi.fn(),
      setRole: vi.fn(),
      supervisor: vi.fn(),
    },
  };
});

vi.mock("./channels-context", () => ({ useChannels: () => fakes.channels }));
vi.mock("../servers/servers-context", () => ({ useServers: () => ({ activeServerId: () => "server-1" }) }));
vi.mock("../plugins/plugins-port", () => ({ desktopPluginsHost: () => fakes.port }));
vi.mock("../../action-toast", () => ({
  actionToast: { success: vi.fn(), warning: vi.fn(), error: vi.fn() },
}));

beforeEach(() => {
  vi.mocked(actionToast.error).mockClear();
  fakes.channels.command.mockResolvedValue(true);
  fakes.channels.editChannel.mockResolvedValue(undefined);
  fakes.port.list.mockResolvedValue(fakes.LIBRARY);
  fakes.port.install.mockResolvedValue(undefined);
  fakes.port.setRole.mockClear();
  fakes.port.setRole.mockResolvedValue(undefined);
  fakes.port.supervisor.mockResolvedValue(null);
  fakes.channels.command.mockClear();
  fakes.port.install.mockClear();
  fakes.agents.splice(
    0,
    fakes.agents.length,
    ...["Chief", "Builder", "Research"].map((name) => ({ id: name.toLowerCase(), name, description: "" })),
  );
});

afterEach(cleanup);

function isToastAction(value: unknown): value is { label: string; onClick: (event: MouseEvent) => void } {
  return typeof value === "object" && value !== null && "onClick" in value && typeof value.onClick === "function";
}

function submitGroupForm() {
  const form = document.querySelector<HTMLFormElement>("form.channel-create-form");
  if (!form) throw new Error("The create group form is not on screen.");
  fireEvent.submit(form);
}

function pickBots(...names: string[]) {
  for (const name of names) fireEvent.click(screen.getByRole("checkbox", { name: new RegExp(name) }));
}

describe("R-SW-07 create group dialog", () => {
  it("R-SW-07 turning the SLPC team switch on checks the SLPC plugin, and off unchecks it", async () => {
    render(() => ChannelCreateDialog());
    const plugin = await screen.findByRole("checkbox", { name: /SLPC workflow/ });
    expect(plugin).not.toBeChecked();
    fireEvent.click(screen.getByRole("switch", { name: "SLPC team" }));
    await waitFor(() => expect(plugin).toBeChecked());
    fireEvent.click(screen.getByRole("switch", { name: "SLPC team" }));
    await waitFor(() => expect(plugin).not.toBeChecked());
  });

  it("R-SW-07 a failed install after the group is saved shows a toast whose action opens the group settings", async () => {
    fakes.port.install.mockRejectedValueOnce(new Error("Plugin not found."));
    render(() => ChannelCreateDialog());
    pickBots("Chief", "Builder");
    fireEvent.click(await screen.findByRole("switch", { name: "SLPC team" }));
    await screen.findByRole("button", { name: /SLPC role for Builder/ });
    submitGroupForm();
    await waitFor(() => expect(actionToast.error).toHaveBeenCalledTimes(1));
    const [message, options] = vi.mocked(actionToast.error).mock.calls[0] ?? [];
    expect(message).toBe(
      "The group was created, but a plugin or SLPC role was not set up. Open the group settings to retry.",
    );
    expect(options?.action).toMatchObject({ label: "Open group settings" });
    const action = options?.action;
    if (!isToastAction(action)) throw new Error("The toast has no action.");
    action.onClick(new MouseEvent("click"));
    const channelId = fakes.channels.command.mock.calls[0]?.[0]?.channelId;
    expect(fakes.channels.editChannel).toHaveBeenCalledWith(channelId);
  });

  it("R-SW-07 when every plugin install succeeds the group save shows no failure toast", async () => {
    render(() => ChannelCreateDialog());
    pickBots("Chief", "Builder");
    fireEvent.click(await screen.findByRole("switch", { name: "SLPC team" }));
    await screen.findByRole("button", { name: /SLPC role for Builder/ });
    submitGroupForm();
    await waitFor(() => expect(fakes.port.install).toHaveBeenCalledTimes(1));
    expect(actionToast.error).not.toHaveBeenCalled();
  });

  it("reuses the bots you have: one supervisor, one lead and the rest peers", async () => {
    render(() => ChannelCreateDialog());
    pickBots("Chief", "Builder", "Research");
    fireEvent.click(await screen.findByRole("switch", { name: "SLPC team" }));
    await screen.findByRole("button", { name: /SLPC role for Research/ });
    submitGroupForm();
    await waitFor(() => expect(fakes.port.setRole).toHaveBeenCalledTimes(3));
    expect(fakes.port.setRole.mock.calls.map((call) => call.slice(1))).toEqual([
      ["chief", "supervisor"],
      ["builder", "lead"],
      ["research", "peer"],
    ]);
    expect(fakes.channels.command.mock.calls[0]?.[0]?.draft.leadAgentId).toBe("builder");
  });

  it("adds the supervisor of the other channels and does not create a channel without a lead", async () => {
    fakes.port.supervisor.mockResolvedValue("research");
    render(() => ChannelCreateDialog());
    await waitFor(() => expect(fakes.port.supervisor).toHaveBeenCalled());
    fireEvent.click(await screen.findByRole("switch", { name: "SLPC team" }));
    await waitFor(() => expect(screen.getByRole("checkbox", { name: /Research/ })).toBeChecked());
    expect(await screen.findByText("Choose one Supervisor and one Lead.")).toBeTruthy();
    submitGroupForm();
    expect(fakes.channels.command).not.toHaveBeenCalled();
    pickBots("Chief");
    await waitFor(() => expect(screen.queryByText("Choose one Supervisor and one Lead.")).toBeNull());
    submitGroupForm();
    await waitFor(() => expect(fakes.port.setRole).toHaveBeenCalledTimes(2));
    expect(fakes.port.setRole.mock.calls.map((call) => call.slice(1))).toEqual([
      ["research", "supervisor"],
      ["chief", "lead"],
    ]);
  });
});
