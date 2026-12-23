import { render } from "@solidjs/testing-library";
import { describe, expect, it } from "vitest";
import { Harness, Workflow } from "../../navigation-icons";

describe("R-SW-19 Harness rail icon", () => {
  it("R-SW-19 the Harness icon draws a different shape from the Workflow icon", () => {
    const harness = render(() => Harness({})).container.innerHTML;
    const workflow = render(() => Workflow({})).container.innerHTML;
    expect(harness).not.toBe("");
    expect(harness).not.toBe(workflow);
  });
});
