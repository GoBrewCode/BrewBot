import { describe, expect, it } from "vitest";
import { slpcRolesOf } from "./channels-draft";

const bots = (...names: string[]) => names.map((name) => ({ id: name, name }));

describe("SLPC roles of a new channel", () => {
  it("reads the role from the bot name, in any order", () => {
    expect(slpcRolesOf(bots("QC", "Peer", "Lead", "Supervisor"), {}, null)).toEqual({
      QC: "qc",
      Peer: "peer",
      Lead: "lead",
      Supervisor: "supervisor",
    });
  });

  it("gives bots with other names one supervisor, one lead and many peers", () => {
    expect(slpcRolesOf(bots("Chief", "Builder", "Research", "Launch"), {}, null)).toEqual({
      Chief: "supervisor",
      Builder: "lead",
      Research: "peer",
      Launch: "peer",
    });
  });

  it("keeps the company supervisor and never adds a second one", () => {
    expect(slpcRolesOf(bots("Supervisor", "Chief", "Builder"), { Builder: "supervisor" }, "Chief")).toEqual({
      Supervisor: "lead",
      Chief: "supervisor",
      Builder: "peer",
    });
  });

  it("keeps a chosen lead when a bot named Lead joins later", () => {
    expect(slpcRolesOf(bots("Chief", "Builder", "Lead"), { Builder: "lead" }, null)).toEqual({
      Chief: "supervisor",
      Builder: "lead",
      Lead: "peer",
    });
  });
});
