import { fireEvent, render, screen } from "@solidjs/testing-library";
import { describe, expect, it, vi } from "vitest";
import { SlpcRoleSelect } from "./SlpcRoleSelect";

describe("R-SW-09 role of a group member", () => {
  it("R-SW-09 offers None and the five roles, and names the member", async () => {
    render(() => SlpcRoleSelect({ agentName: "Agent demo", value: null, onChange: vi.fn() }));
    const select = screen.getByRole("combobox", { name: "SLPC role of Agent demo" });
    const options = Array.from(select.querySelectorAll("option")).map((option) => option.textContent);
    expect(options).toEqual(["No role", "Supervisor", "Chief of staff", "Lead", "Peer", "QC"]);
  });

  it("R-SW-09 sends the chosen role, and None clears it", async () => {
    const onChange = vi.fn();
    render(() => SlpcRoleSelect({ agentName: "Agent demo", value: "peer", onChange }));
    const select = screen.getByRole("combobox", { name: "SLPC role of Agent demo" });
    fireEvent.change(select, { target: { value: "lead" } });
    expect(onChange).toHaveBeenLastCalledWith("lead");
    fireEvent.change(select, { target: { value: "" } });
    expect(onChange).toHaveBeenLastCalledWith(null);
  });

  it("R-SW-09 keeps the chosen value shown after a change instead of flashing the old role", async () => {
    const onChange = vi.fn();
    render(() => SlpcRoleSelect({ agentName: "Agent demo", value: "peer", onChange }));
    const select = screen.getByRole("combobox", { name: "SLPC role of Agent demo" });
    fireEvent.change(select, { target: { value: "lead" } });
    expect(onChange).toHaveBeenLastCalledWith("lead");
    expect(select).toHaveProperty("value", "lead");
  });
});
