import { cleanup, fireEvent, render, screen, waitFor } from "@solidjs/testing-library";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { actionToast } from "../../app/action-toast";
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
  const agents: { id: string; name: string; title?: string; description: string }[] = [];
  const channelList: {
    id: string;
    name: string;
    title: string;
    instructions: string;
    members: { agentId: string }[];
    leadAgentId: string | null;
    archived: boolean;
    isolated?: boolean;
  }[] = [];
  const server: { kind: "local" | "remote"; role: string } = { kind: "local", role: "owner" };
  const harness: object | undefined = undefined;
  return {
    LIBRARY,
    server,
    harness,
    agents,
    channels: {
      agents: () => fakes.agents,
      state: { pending: false, error: null, errorReference: null, department: false, channels: channelList },
      command: vi.fn(),
      closeEditor: vi.fn(),
      editChannel: vi.fn(),
    },
    port: {
      list: vi.fn(),
      install: vi.fn(),
      setRole: vi.fn(),
      supervisor: vi.fn(),
      chief: vi.fn(),
      createCompanyBot: vi.fn(),
      roles: vi.fn(),
    },
  };
});

vi.mock("./channels-context", () => ({ useChannels: () => fakes.channels }));
vi.mock("../servers/servers-context", () => ({
  useServers: () => ({ activeServerId: () => "server-1", activeServer: () => fakes.server }),
}));
vi.mock("../slpc-board/slpc-harness-access", () => ({ useActiveHarnessHost: () => () => fakes.harness }));
vi.mock("../plugins/plugins-port", () => ({ desktopPluginsHost: () => fakes.port }));
vi.mock("../../app/action-toast", () => ({
  actionToast: { success: vi.fn(), warning: vi.fn(), error: vi.fn() },
}));

beforeEach(() => {
  fakes.server.kind = "local";
  fakes.port.list.mockClear();
  vi.mocked(actionToast.error).mockClear();
  fakes.channels.command.mockResolvedValue(true);
  fakes.channels.editChannel.mockResolvedValue(undefined);
  fakes.port.list.mockResolvedValue(fakes.LIBRARY);
  fakes.port.install.mockResolvedValue(undefined);
  fakes.port.setRole.mockClear();
  fakes.port.setRole.mockResolvedValue(undefined);
  fakes.port.supervisor.mockResolvedValue(null);
  fakes.port.chief.mockResolvedValue(null);
  fakes.port.createCompanyBot.mockReset();
  fakes.port.createCompanyBot.mockImplementation(async (role: string) => `new-${role}`);
  fakes.channels.state.department = false;
  fakes.port.roles.mockReset();
  fakes.port.roles.mockResolvedValue([]);
  fakes.channels.state.channels.splice(0);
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

async function pickRole(name: string, role: string) {
  const trigger = await screen.findByRole("button", { name: new RegExp(`SLPC role for ${name}`) });
  await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
  fireEvent.pointerDown(trigger, { button: 0, pointerType: "mouse" });
  fireEvent.click(trigger);
  const options = await screen.findAllByRole("option", { name: role, hidden: true });
  const open = options.find((option) => !option.closest("[data-closed]"));
  if (!open) throw new Error(`The ${role} option is not open for ${name}.`);
  fireEvent.click(open);
  await waitFor(() => expect(trigger).toHaveTextContent(role));
}

describe("R-SW-07 create group dialog", () => {
  it("on a joined server without Harness it offers no plugins of this computer and no SLPC team", () => {
    fakes.server.kind = "remote";
    render(ChannelCreateDialog, {});
    expect(fakes.port.list).not.toHaveBeenCalled();
    expect(screen.queryByRole("switch", { name: /SLPC team/ })).toBeNull();
  });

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

  it("R-ORG-06 the first department gets a new Chief of staff next to the bots you have", async () => {
    fakes.channels.state.department = true;
    render(() => ChannelCreateDialog());
    expect(await screen.findByRole("heading", { name: "New department" })).toBeTruthy();
    pickBots("Chief", "Builder", "Research");
    expect(await screen.findByText(/^The app creates a Chief of staff bot/)).toBeTruthy();
    submitGroupForm();
    await waitFor(() => expect(fakes.port.setRole).toHaveBeenCalledTimes(6));
    expect(fakes.port.setRole.mock.calls.map((call) => call.slice(1))).toEqual([
      ["chief", "lead"],
      ["builder", "peer"],
      ["research", "peer"],
      ["new-chief", "chief"],
      ["new-supervisor", "supervisor"],
      ["new-qc", "qc"],
    ]);
    expect(fakes.channels.command.mock.calls[0]?.[0]?.draft.leadAgentId).toBe("chief");
  });

  it("R-ORG-06 does not create a bot again after the channel could not be saved", async () => {
    fakes.channels.state.department = true;
    fakes.channels.command.mockResolvedValueOnce(false);
    render(() => ChannelCreateDialog());
    pickBots("Builder");
    await screen.findByText(/^The app creates a Chief of staff bot/);
    submitGroupForm();
    await waitFor(() => expect(fakes.channels.command).toHaveBeenCalledTimes(1));
    await waitFor(() => {
      submitGroupForm();
      expect(fakes.channels.command).toHaveBeenCalledTimes(2);
    });
    expect(fakes.port.createCompanyBot).toHaveBeenCalledTimes(4);
  });

  it("R-ORG-06 uses the bot that is already the Chief of staff by title", async () => {
    fakes.agents.push({ id: "boss", name: "Boss", title: "Chief of staff", description: "" });
    fakes.channels.state.department = true;
    render(() => ChannelCreateDialog());
    pickBots("Builder");
    await waitFor(() => expect(screen.getByRole("checkbox", { name: /Boss/ })).toBeChecked());
    submitGroupForm();
    await waitFor(() => expect(fakes.port.setRole).toHaveBeenCalledTimes(5));
    expect(fakes.port.setRole.mock.calls.map((call) => call.slice(1))).toEqual([
      ["builder", "lead"],
      ["boss", "chief"],
      ["new-supervisor", "supervisor"],
      ["new-peer", "peer"],
      ["new-qc", "qc"],
    ]);
    expect(fakes.port.createCompanyBot).not.toHaveBeenCalledWith("chief", expect.anything());
  });

  it("adds the supervisor of the other channels and a new bot for each role that nobody has", async () => {
    fakes.port.supervisor.mockResolvedValue("research");
    render(() => ChannelCreateDialog());
    await waitFor(() => expect(fakes.port.supervisor).toHaveBeenCalled());
    fireEvent.click(await screen.findByRole("switch", { name: "SLPC team" }));
    await waitFor(() => expect(screen.getByRole("checkbox", { name: /Research/ })).toBeChecked());
    expect(await screen.findByText(/The app adds: Lead, Peer, QC\.$/)).toBeTruthy();
    pickBots("Chief");
    expect(await screen.findByText(/The app adds: Peer, QC\.$/)).toBeTruthy();
    submitGroupForm();
    await waitFor(() => expect(fakes.port.setRole).toHaveBeenCalledTimes(5));
    expect(fakes.port.setRole.mock.calls.map((call) => call.slice(1))).toEqual([
      ["research", "supervisor"],
      ["chief", "lead"],
      ["new-chief", "chief"],
      ["new-peer", "peer"],
      ["new-qc", "qc"],
    ]);
  });

  it("adds the company supervisor when its id loads after the switch is turned on", async () => {
    let loadSupervisor: (id: string | null) => void = () => undefined;
    fakes.port.supervisor.mockReturnValueOnce(
      new Promise<string | null>((resolve) => {
        loadSupervisor = resolve;
      }),
    );
    render(() => ChannelCreateDialog());
    pickBots("Chief");
    fireEvent.click(await screen.findByRole("switch", { name: "SLPC team" }));
    loadSupervisor("research");
    await waitFor(() => expect(screen.getByRole("checkbox", { name: /Research/ })).toBeChecked());
  });

  it("does not add the company supervisor again after the user unticks it", async () => {
    fakes.port.supervisor.mockResolvedValue("research");
    render(() => ChannelCreateDialog());
    await waitFor(() => expect(fakes.port.supervisor).toHaveBeenCalled());
    fireEvent.click(await screen.findByRole("switch", { name: "SLPC team" }));
    const research = await screen.findByRole("checkbox", { name: /Research/ });
    await waitFor(() => expect(research).toBeChecked());
    fireEvent.click(research);
    await waitFor(() => expect(research).not.toBeChecked());
    fireEvent.click(await screen.findByRole("switch", { name: "SLPC team" }));
    fireEvent.click(await screen.findByRole("switch", { name: "SLPC team" }));
    await waitFor(() => expect(research).not.toBeChecked());
  });

  it("lets the user untick the company supervisor, pick another member as Supervisor and create", async () => {
    fakes.agents.push({ id: "launch", name: "Launch", description: "" });
    fakes.port.supervisor.mockResolvedValue("research");
    render(() => ChannelCreateDialog());
    await waitFor(() => expect(fakes.port.supervisor).toHaveBeenCalled());
    pickBots("Chief", "Builder", "Launch");
    fireEvent.click(await screen.findByRole("switch", { name: "SLPC team" }));
    await waitFor(() => expect(screen.getByRole("checkbox", { name: /Research/ })).toBeChecked());
    fireEvent.click(screen.getByRole("checkbox", { name: /Research/ }));
    await waitFor(() => expect(screen.getByRole("checkbox", { name: /Research/ })).not.toBeChecked());
    await pickRole("Launch", "Supervisor");
    submitGroupForm();
    await waitFor(() => expect(fakes.port.setRole).toHaveBeenCalledTimes(5));
    expect(fakes.port.setRole.mock.calls.map((call) => call.slice(1))).toEqual([
      ["chief", "lead"],
      ["builder", "peer"],
      ["launch", "supervisor"],
      ["new-chief", "chief"],
      ["new-qc", "qc"],
    ]);
    expect(actionToast.error).not.toHaveBeenCalled();
  });

  it("shows the replacing hint and gives the new Supervisor to every other channel with its draft kept", async () => {
    fakes.port.supervisor.mockResolvedValue("research");
    fakes.channels.state.channels.push({
      id: "ops",
      name: "Ops",
      title: "Ops title",
      instructions: "Run ops.",
      members: [{ agentId: "research" }],
      leadAgentId: "research",
      archived: false,
      isolated: true,
    });
    fakes.port.roles.mockImplementation(async (channelId: string) =>
      channelId === "ops" ? [{ agentId: "research", role: "supervisor" }] : [],
    );
    render(() => ChannelCreateDialog());
    await waitFor(() => expect(fakes.port.supervisor).toHaveBeenCalled());
    pickBots("Chief", "Builder");
    fireEvent.click(await screen.findByRole("switch", { name: "SLPC team" }));
    await waitFor(() => expect(screen.getByRole("checkbox", { name: /Research/ })).toBeChecked());
    await pickRole("Chief", "Supervisor");
    expect(await screen.findByText("Chief replaces Research as the Supervisor of every channel.")).toBeTruthy();
    submitGroupForm();
    await waitFor(() => expect(fakes.port.setRole).toHaveBeenCalledTimes(6));
    expect(fakes.channels.command).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "save",
        channelId: "ops",
        update: true,
        draft: {
          name: "Ops",
          title: "Ops title",
          instructions: "Run ops.",
          members: [{ agentId: "research" }, { agentId: "chief" }],
          leadAgentId: "research",
          isolated: true,
          browser: undefined,
          icon: undefined,
        },
      }),
    );
    expect(fakes.port.setRole.mock.calls.map((call) => call.slice(1))).toEqual([
      ["new-chief", "chief"],
      ["chief", "supervisor"],
      ["builder", "lead"],
      ["research", "peer"],
      ["new-chief", "chief"],
      ["new-qc", "qc"],
    ]);
    expect(actionToast.error).not.toHaveBeenCalled();
  });
});
