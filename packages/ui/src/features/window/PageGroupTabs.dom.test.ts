import { fireEvent, render } from "@solidjs/testing-library";
import { describe, expect, it, vi } from "vitest";
import { PageGroupTabs } from "./PageGroupTabs";

describe("R-SW-16 page group tabs", () => {
  it("R-SW-16 shows each tab and reports the tab a person picks", () => {
    const onChange = vi.fn();
    const { getByRole } = render(() =>
      PageGroupTabs({
        label: "Pages",
        value: "tasks",
        onChange,
        tabs: [
          { id: "slpcBoard", label: "Work items" },
          { id: "tasks", label: "Threads" },
        ],
      }),
    );
    expect(getByRole("tablist").getAttribute("aria-label")).toBe("Pages");
    expect(getByRole("tab", { name: "Threads" }).getAttribute("aria-selected")).toBe("true");
    fireEvent.mouseDown(getByRole("tab", { name: "Work items" }));
    fireEvent.click(getByRole("tab", { name: "Work items" }));
    expect(onChange).toHaveBeenCalledWith("slpcBoard");
  });
});
