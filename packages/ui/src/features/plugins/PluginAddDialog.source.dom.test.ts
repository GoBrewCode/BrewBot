import type { PluginPreview } from "@brewbot/contracts/ipc";
import { cleanup, fireEvent, render, screen } from "@solidjs/testing-library";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PluginAddDialog, type PluginAddDialogProps } from "./PluginAddDialog";

afterEach(cleanup);

const PREVIEW: PluginPreview = {
  draftId: "draft-link",
  name: "Linked pack",
  version: "0.3.0",
  description: "From GitHub.",
  sourcePath: "https://github.com/acme/demo-plugins/tree/main/pack",
  unsupported: [],
  skills: [
    { path: "skills/demo", slug: "demo", name: "demo", description: "Demo.", problem: null, files: [], scripts: [] },
  ],
};

function open(overrides: Partial<PluginAddDialogProps> = {}) {
  const props: PluginAddDialogProps = {
    preview: null,
    pending: false,
    error: null,
    onSubmit: vi.fn(),
    onCancel: vi.fn(),
    library: [
      { pluginId: "plugin-a", name: "Library pack", version: "1.0.0", installed: false },
      { pluginId: "plugin-b", name: "Installed pack", version: "2.0.0", installed: true },
    ],
    onChooseFolder: vi.fn(),
    onPreviewLink: vi.fn(),
    onInstallLibrary: vi.fn(),
    onBack: vi.fn(),
    ...overrides,
  };
  render(() => PluginAddDialog(props));
  return props;
}

describe("R-SW-05 add plugin source step", () => {
  it("R-SW-05 previews a pasted GitHub link without the surrounding spaces", () => {
    const props = open();
    fireEvent.input(screen.getByLabelText("GitHub link"), {
      target: { value: "  https://github.com/acme/demo-plugins  " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Preview link" }));
    expect(props.onPreviewLink).toHaveBeenCalledWith("https://github.com/acme/demo-plugins");
  });

  it("R-SW-05 keeps Preview link disabled while the link is empty", () => {
    open();
    expect(screen.getByRole("button", { name: "Preview link" })).toHaveProperty("disabled", true);
  });

  it("R-SW-05 chooses a folder through the same dialog", () => {
    const props = open();
    fireEvent.click(screen.getByRole("button", { name: "Choose folder" }));
    expect(props.onChooseFolder).toHaveBeenCalledTimes(1);
  });

  it("R-SW-05 installs a library plugin with one click and does not offer an installed one", () => {
    const props = open();
    expect(screen.getByRole("button", { name: /Installed pack/u })).toHaveProperty("disabled", true);
    fireEvent.click(screen.getByRole("button", { name: /Library pack/u }));
    expect(props.onInstallLibrary).toHaveBeenCalledWith("plugin-a");
  });

  it("R-SW-05 shows the trust line in the source step", () => {
    open();
    expect(screen.getByText(/Add only sources you trust/u)).toBeTruthy();
  });
});

describe("R-SW-05 add plugin preview step", () => {
  it("R-SW-05 lists the skills of the preview and sends the chosen ones", () => {
    const props = open({ preview: PREVIEW });
    expect(screen.getByText("Linked pack")).toBeTruthy();
    expect(screen.queryByLabelText("GitHub link")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Add plugin" }));
    expect(props.onSubmit).toHaveBeenCalledWith(["skills/demo"]);
  });

  it("R-SW-05 Back returns to the source step", () => {
    const props = open({ preview: PREVIEW });
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(props.onBack).toHaveBeenCalledTimes(1);
  });
});
