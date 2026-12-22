import { render } from "@solidjs/testing-library";
import { createComponent } from "@solidjs/web";
import { describe, expect, it } from "vitest";
import { createSlpcFilterRequest } from "./slpc-filter-request";

describe("R-SW-16 the filter that opens the Harness page", () => {
  it("R-SW-16 a page takes the filter in its component body, and the next page gets none", () => {
    const request = createSlpcFilterRequest();
    const taken: unknown[] = [];
    function Page() {
      taken.push(request.take());
      return null;
    }
    request.set({ state: "Active" });
    render(() => createComponent(Page, {})).unmount();
    render(() => createComponent(Page, {})).unmount();
    expect(taken).toEqual([{ state: "Active" }, null]);
  });
});
