import type { PluginPreview } from "@brewbot/contracts/ipc";
import { cleanup, fireEvent, render, screen } from "@solidjs/testing-library";
import { afterEach, describe, expect, it, vi } from "vitest";

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

import { PluginAddDialog } from "./PluginAddDialog";

afterEach(cleanup);

function preview(): PluginPreview {
  return {
    draftId: "draft-demo",
    name: "Demo writing pack",
    version: "1.2.0",
    description: "Demo skills for drafting text.",
    sourcePath: "/Demo/plugins/writing-pack",
    unsupported: [],
    skills: [
      {
        path: "/Demo/writing/draft",
        slug: "draft",
        name: "demo-draft",
        description: "Draft text.",
        problem: null,
        files: [],
        scripts: [],
      },
      {
        path: "/Demo/writing/outline",
        slug: "outline",
        name: "demo-outline",
        description: "Outline text.",
        problem: null,
        files: [],
        scripts: [],
      },
      {
        path: "/Demo/writing/broken",
        slug: "broken",
        name: "demo-broken",
        description: "",
        problem: "The SKILL.md file has no name.",
        files: [],
        scripts: [],
      },
    ],
  };
}

function open(overrides: Partial<Parameters<typeof PluginAddDialog>[0]> = {}) {
  const props = {
    preview: preview(),
    pending: false,
    error: null,
    onSubmit: vi.fn(),
    onCancel: vi.fn(),
    ...overrides,
  };
  render(() => PluginAddDialog(props));
  return props;
}

function submit(): HTMLElement {
  return screen.getByRole("button", { name: "Add plugin" });
}

describe("R-SW-06 Add from folder", () => {
  it("R-SW-06 add with one skill unchecked sends only the other usable skills", async () => {
    const props = open();
    fireEvent.click(screen.getByLabelText(/demo-outline/));
    await settle();
    fireEvent.click(submit());
    expect(props.onSubmit).toHaveBeenCalledWith(["/Demo/writing/draft"]);
  });

  it("R-SW-06 a broken skill cannot be chosen and does not block the add", async () => {
    const props = open();
    expect(screen.getByLabelText(/demo-broken/).hasAttribute("disabled")).toBe(true);
    expect(submit().hasAttribute("disabled")).toBe(false);
    fireEvent.click(submit());
    expect(props.onSubmit).toHaveBeenCalledWith(["/Demo/writing/draft", "/Demo/writing/outline"]);
  });

  it("R-SW-06 cancel closes the dialog without adding", async () => {
    const props = open();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(props.onCancel).toHaveBeenCalledTimes(1);
    expect(props.onSubmit).not.toHaveBeenCalled();
  });

  it("R-SW-06 Add is off when no skill is chosen", async () => {
    const props = open();
    fireEvent.click(screen.getByLabelText(/demo-draft/));
    fireEvent.click(screen.getByLabelText(/demo-outline/));
    await settle();
    await settle();
    expect(submit().hasAttribute("disabled")).toBe(true);
    fireEvent.click(submit());
    expect(props.onSubmit).not.toHaveBeenCalled();
  });

  it("R-SW-06 an add error stays in the dialog", async () => {
    open({ error: "The plugin folder changed while it was being added." });
    expect(screen.getByRole("alert").textContent).toContain("The plugin folder changed");
  });
});
