import { fireEvent, render, screen } from "@solidjs/testing-library";
import { describe, expect, it, vi } from "vitest";
import { createFirstAgentDraft, FIRST_AGENT_SUGGESTIONS, FirstAgentSetup } from "./FirstAgentSetup";

function setup(mode: "first" | "additional") {
  const teamOffer = { onCreate: vi.fn(), onSkip: vi.fn() };
  render(() =>
    FirstAgentSetup({
      value: createFirstAgentDraft(),
      suggestions: FIRST_AGENT_SUGGESTIONS,
      mode,
      teamOffer,
      onChange: vi.fn(),
      onSubmit: vi.fn(),
    }),
  );
  return teamOffer;
}

describe("R-SW-17 team offer on the first run", () => {
  it("R-SW-17 offers the SLPC team before the first bot, and the person can skip it", async () => {
    const offer = setup("first");
    fireEvent.click(await screen.findByRole("button", { name: "Create SLPC team" }));
    expect(offer.onCreate).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Not now" }));
    expect(offer.onSkip).toHaveBeenCalledTimes(1);
  });

  it("R-SW-17 does not offer the team when the person adds one more bot", () => {
    setup("additional");
    expect(screen.queryByRole("button", { name: "Create SLPC team" })).toBeNull();
  });
});
