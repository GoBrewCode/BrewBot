import { SlpcDepartments, type SlpcDepartmentsProps } from "@brewbot/ui/features/slpc-board/SlpcDepartments";
import { fireEvent, render, screen, waitFor } from "@solidjs/testing-library";
import { createComponent } from "@solidjs/web";
import { describe, expect, it, vi } from "vitest";

const AGENTS = ["Lead", "Peer", "Spare"].map((name) => ({
  id: name.toLowerCase(),
  name,
  avatarSeed: name,
  avatarHue: null,
  avatarColor: null,
  avatarUrl: null,
}));

function show() {
  const props = {
    department: {
      id: "a",
      name: "Product",
      memberIds: ["lead", "peer"],
      roles: [{ agentId: "lead", role: "lead" as const }],
    },
    agents: AGENTS,
    busy: false,
    stageOpen: true,
    onStageOpenChange: vi.fn(),
    onMember: vi.fn(),
    onSetRole: vi.fn(),
    onCreateBot: vi.fn(async () => {}),
  };
  render(() => createComponent(SlpcDepartments, props));
  return props;
}

describe("department settings", () => {
  it("stands every member on the stage, and a click on a bot goes to its role", () => {
    show();
    const peer = screen.getByRole("button", { name: "SLPC role of Peer" });
    expect(peer).toHaveTextContent("No role");
    fireEvent.click(peer);
    expect(screen.getByRole("combobox", { name: "SLPC role of Peer" })).toHaveFocus();
  });

  it("changes roles and members, and names the missing roles", async () => {
    const props = show();
    expect(screen.getByText("This team still needs: Supervisor, Peer, QC")).toBeInTheDocument();
    fireEvent.change(screen.getByRole("combobox", { name: "SLPC role of Peer" }), { target: { value: "qc" } });
    expect(props.onSetRole).toHaveBeenCalledWith("peer", "qc");
    fireEvent.click(screen.getByRole("button", { name: "Remove Peer" }));
    fireEvent.click(await screen.findByRole("button", { name: "Remove" }));
    fireEvent.change(screen.getByLabelText("Add member"), { target: { value: "spare" } });
    expect(props.onMember.mock.calls).toEqual([
      ["peer", false],
      ["spare", true],
    ]);
  });

  it("asks the person to confirm before a member leaves, and keeps the member on cancel", async () => {
    const props = show();
    fireEvent.click(screen.getByRole("button", { name: "Remove Peer" }));
    expect(await screen.findByText("Remove Peer from this department?")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(props.onMember).not.toHaveBeenCalled();
  });
});

function teamProps(overrides: Partial<SlpcDepartmentsProps> = {}): SlpcDepartmentsProps {
  return {
    department: {
      id: "a",
      name: "Product",
      memberIds: ["lead", "peer"],
      roles: [{ agentId: "lead", role: "lead" as const }],
    },
    agents: AGENTS,
    busy: false,
    stageOpen: true,
    onStageOpenChange: vi.fn(),
    onMember: vi.fn(),
    onSetRole: vi.fn(),
    onCreateBot: vi.fn(async () => {}),
    ...overrides,
  };
}

describe("R-RB-34 team of one channel", () => {
  it("R-RB-34 creates a bot in this channel with the trimmed name, then clears the field", async () => {
    const onCreateBot = vi.fn(async () => {});
    render(() => createComponent(SlpcDepartments, teamProps({ onCreateBot })));
    fireEvent.input(screen.getByLabelText("Bot name"), { target: { value: " Scout " } });
    fireEvent.click(screen.getByRole("button", { name: "New bot" }));
    await waitFor(() => expect(onCreateBot).toHaveBeenCalledWith("Scout"));
    await waitFor(() => expect(screen.getByLabelText("Bot name")).toHaveValue(""));
  });

  it("R-RB-34 keeps the typed name and shows an alert when the bot is not created", async () => {
    const onCreateBot = vi.fn(async () => {
      throw new Error("create failed");
    });
    render(() => createComponent(SlpcDepartments, teamProps({ onCreateBot })));
    fireEvent.input(screen.getByLabelText("Bot name"), { target: { value: "Scout" } });
    fireEvent.click(screen.getByRole("button", { name: "New bot" }));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByLabelText("Bot name")).toHaveValue("Scout");
  });
});
