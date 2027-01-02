import { afterEach, describe, expect, it } from "vitest";
import { readToonStageOpen, setToonStageOpen } from "./toon-stage-preference";

describe("toon stage preference", () => {
  afterEach(() => {
    window.localStorage.clear();
  });

  it("opens the stages by default and remembers a closed choice", () => {
    expect(readToonStageOpen()).toBe(true);
    setToonStageOpen(false);
    expect(readToonStageOpen()).toBe(false);
    setToonStageOpen(true);
    expect(readToonStageOpen()).toBe(true);
  });
});
