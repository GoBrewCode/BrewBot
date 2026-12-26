import { fireEvent, render, screen } from "@solidjs/testing-library";
import { createComponent } from "solid-js";
import { describe, expect, it, vi } from "vitest";
import { type SlpcStageMember, SlpcTeamStage } from "./SlpcTeamStage";
import type { SlpcBoardAgent } from "./slpc-board-model";

function agentNamed(name: string, index = 0): SlpcBoardAgent {
  return {
    id: `agent-${name}-${index}`,
    name,
    avatarSeed: `seed-${name}-${index}`,
    avatarHue: null,
    avatarColor: null,
    avatarUrl: null,
  };
}

function renderStage(members: SlpcStageMember[], onTag = vi.fn()) {
  render(() => createComponent(SlpcTeamStage, { members, open: true, onOpenChange: vi.fn(), onTag }));
  return onTag;
}

function tagNames(): string[] {
  return screen.getAllByRole("button", { name: /^Tag / }).map((button) => button.getAttribute("aria-label") ?? "");
}

describe("SLPC team stage", () => {
  it("shows supervisor and lead first, then members with a task, then the others", () => {
    renderStage([
      { agent: agentNamed("Peer Idle"), role: "peer", working: false },
      { agent: agentNamed("Lead Ana"), role: "lead", working: false },
      { agent: agentNamed("QC Bo"), role: "qc", task: { id: 3, title: "Check login" }, working: true },
      { agent: agentNamed("Boss Cy"), role: "supervisor", working: false },
      { agent: agentNamed("Peer Dee"), role: "peer", task: { id: 4, title: "Write tests" }, working: true },
    ]);

    expect(tagNames()).toEqual(["Tag Boss Cy", "Tag Lead Ana", "Tag QC Bo", "Tag Peer Dee", "Tag Peer Idle"]);
  });

  it("shows at most eight members and says how many are left", () => {
    const members = Array.from({ length: 100 }, (_, index) => ({
      agent: agentNamed(`Peer ${index}`, index),
      role: "peer" as const,
      working: false,
    }));
    renderStage(members);

    expect(tagNames()).toHaveLength(8);
    expect(screen.getByText("92 more")).toBeInTheDocument();
  });

  it("passes the tagged agent to the callback when its button is pressed", () => {
    const onTag = renderStage([
      { agent: agentNamed("Lead Ana", 1), role: "lead", working: false },
      { agent: agentNamed("QC Bo", 2), role: "qc", working: false },
    ]);

    fireEvent.click(screen.getByRole("button", { name: "Tag QC Bo" }));

    expect(onTag).toHaveBeenCalledTimes(1);
    expect(onTag).toHaveBeenCalledWith(expect.objectContaining({ id: "agent-QC Bo-2", name: "QC Bo" }));
  });
});
