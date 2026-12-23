import type { AgentStatus, ClientAgentModelOption } from "@brewbot/contracts/ipc";
import type { AgentProfile } from "@brewbot/ui/data";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@solidjs/testing-library";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AgentProfileLoad } from "./AgentProfileLoad";

const AGENT: AgentProfile = {
  id: "agent-1",
  name: "Old name",
  title: "",
  description: "Old description",
  notifications: true,
  provider: "claude",
  model: "claude-sonnet-5-6",
  reasoningEffort: "medium",
  threadId: null,
  workspacePath: "/workspace",
  avatarSeed: "agent-1",
  avatarHue: null,
  avatarUrl: null,
  updatedAt: null,
  time: "",
  preview: "",
};
const MODELS: ClientAgentModelOption[] = ["claude-sonnet-5-6", "claude-opus-5-6"].map((id) => ({
  provider: "claude",
  id,
  name: id,
  description: "",
  defaultReasoningEffort: "medium",
  supportedReasoningEfforts: ["low", "medium", "high"],
}));
const STATUS: AgentStatus = {
  phase: "ready",
  cliVersion: null,
  auth: { kind: "chatgpt", email: null },
  capabilities: { chat: "ready", browser: "ready", computerUse: "ready" },
  message: null,
  fullAccess: true,
  providers: [{ id: "claude", state: "available", version: null, message: null }],
};
const PROFILE = `---
name: Reviewer
description: Reviews code.
model: opus
tools: Bash
permissionMode: bypassPermissions
---
Read the diff first.`;

afterEach(cleanup);

async function openPreview(text = PROFILE) {
  const calls = {
    read: vi.fn(async () => ({ fileName: "AGENTS.md" as const, exists: true, text: "Old rules" })),
    save: vi.fn(async (_agentId: string, next: string) => ({
      fileName: "AGENTS.md" as const,
      exists: true,
      text: next,
    })),
    updateAgent: vi.fn(async () => undefined),
    updateRuntime: vi.fn(async () => true),
  };
  render(() => (
    <AgentProfileLoad
      agent={AGENT}
      runtimeSettings={{ provider: "claude", model: "claude-sonnet-5-6", reasoningEffort: "medium" }}
      modelOptions={MODELS}
      agentStatus={STATUS}
      instructions={calls}
      onUpdateAgent={calls.updateAgent}
      onUpdateRuntimeSettings={calls.updateRuntime}
    />
  ));
  fireEvent.change(screen.getByLabelText("Profile file"), {
    target: { files: [new File([text], "reviewer.md")] },
  });
  const dialog = within(await screen.findByRole("alertdialog", { name: "Load a profile for Old name" }));
  return { calls, dialog };
}

function expectNothingSaved(calls: Awaited<ReturnType<typeof openPreview>>["calls"]) {
  expect(calls.save).not.toHaveBeenCalled();
  expect(calls.updateAgent).not.toHaveBeenCalled();
  expect(calls.updateRuntime).not.toHaveBeenCalled();
}

describe("AgentProfileLoad", () => {
  it("shows old and new values and saves nothing before the user confirms", async () => {
    const { calls, dialog } = await openPreview();

    for (const value of ["Old name", "Reviewer", "Old rules", "Read the diff first."])
      expect(dialog.getByText(value)).toBeInTheDocument();
    expect(dialog.getByText(/tools and permissionMode/)).toBeInTheDocument();
    expect(dialog.queryByRole("checkbox", { name: "Title" })).toBeNull();
    expectNothingSaved(calls);

    fireEvent.click(dialog.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expectNothingSaved(calls);
  });

  it("saves only the selected fields", async () => {
    const { calls, dialog } = await openPreview();
    fireEvent.click(dialog.getByRole("checkbox", { name: "Name" }));
    await waitFor(() => expect(dialog.getByRole("checkbox", { name: "Name" })).not.toBeChecked());
    fireEvent.click(dialog.getByRole("button", { name: "Apply" }));

    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(calls.save).toHaveBeenCalledExactlyOnceWith("agent-1", "Read the diff first.", "Old rules");
    expect(calls.updateAgent).toHaveBeenCalledExactlyOnceWith("agent-1", { description: "Reviews code." });
    const opus = { provider: "claude", model: "claude-opus-5-6", reasoningEffort: "medium" };
    expect(calls.updateRuntime).toHaveBeenCalledExactlyOnceWith("agent-1", opus, opus);
  });

  it("asks for a field when none is selected", async () => {
    const { calls, dialog } = await openPreview("---\nname: Old name\n---\nNew rules");
    fireEvent.click(dialog.getByRole("checkbox", { name: "Instructions" }));
    await waitFor(() => expect(dialog.getByRole("checkbox", { name: "Instructions" })).not.toBeChecked());
    fireEvent.click(dialog.getByRole("button", { name: "Apply" }));

    expect(await dialog.findByText("Select at least one field.")).toBeInTheDocument();
    expectNothingSaved(calls);
  });

  it("keeps the fields that were not saved when a save fails", async () => {
    const { calls, dialog } = await openPreview();
    calls.updateAgent.mockRejectedValueOnce(new Error("Host is full."));
    fireEvent.click(dialog.getByRole("button", { name: "Apply" }));

    expect(await dialog.findByText("Host is full.")).toBeInTheDocument();
    expect(dialog.queryByRole("checkbox", { name: "Instructions" })).toBeNull();
    expect(dialog.getByRole("checkbox", { name: "Name" })).toBeChecked();
    expect(calls.updateRuntime).not.toHaveBeenCalled();
  });
});
