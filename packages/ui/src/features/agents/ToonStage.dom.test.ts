import { fireEvent, render, screen } from "@solidjs/testing-library";
import { createComponent, createSignal } from "solid-js";
import { expect, it } from "vitest";
import { ToonStage } from "./ToonStage";

it("opens and closes the stage from its toggle button", async () => {
  const [open, setOpen] = createSignal(true);
  render(() =>
    createComponent(ToonStage, {
      label: "Team",
      get open() {
        return open();
      },
      onOpenChange: (next: boolean) => setOpen(next),
      collapsed: "Three more",
      children: "Members on stage",
    }),
  );

  expect(screen.getByRole("button", { name: "Hide the stage" })).toHaveAttribute("aria-expanded", "true");
  fireEvent.click(screen.getByRole("button", { name: "Hide the stage" }));

  expect(await screen.findByText("Three more")).toBeInTheDocument();
  expect(await screen.findByRole("button", { name: "Show the stage" })).toHaveAttribute("aria-expanded", "false");

  fireEvent.click(screen.getByRole("button", { name: "Show the stage" }));

  expect(await screen.findByRole("button", { name: "Hide the stage" })).toHaveAttribute("aria-expanded", "true");
});
