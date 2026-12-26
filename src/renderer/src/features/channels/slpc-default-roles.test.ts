import { describe, expect, it } from "vitest";
import { slpcRolesOf } from "./channels-draft";

const bots = (...names: string[]) => names.map((name) => ({ id: name, name }));

const NONE = { supervisor: null, chief: null };
const CHIEF = { supervisor: "Chief", chief: null };

describe("SLPC roles of a new channel", () => {
  it("reads the role from the bot name, in any order", () => {
    expect(slpcRolesOf(bots("QC", "Peer", "Lead", "Supervisor"), {}, NONE)).toEqual({
      QC: "qc",
      Peer: "peer",
      Lead: "lead",
      Supervisor: "supervisor",
    });
  });

  it("gives bots with other names one lead and many peers, and leaves the company roles open", () => {
    expect(slpcRolesOf(bots("Chief", "Builder", "Research", "Launch"), {}, NONE)).toEqual({
      Chief: "lead",
      Builder: "peer",
      Research: "peer",
      Launch: "peer",
    });
  });

  it("R-ORG-05 knows the CEO and the Chief of staff by name, and gives neither of them the lead", () => {
    expect(slpcRolesOf(bots("CEO", "Chief of staff", "Builder"), {}, NONE)).toEqual({
      CEO: "supervisor",
      "Chief of staff": "chief",
      Builder: "lead",
    });
  });

  it("keeps the company supervisor as the default supervisor", () => {
    expect(slpcRolesOf(bots("Chief", "Builder"), {}, CHIEF)).toEqual({ Chief: "supervisor", Builder: "lead" });
  });

  it("lets a Supervisor chosen in the dialog replace the company one", () => {
    expect(
      slpcRolesOf(bots("Supervisor", "Chief", "Builder"), { Builder: "supervisor", Chief: "peer" }, CHIEF),
    ).toEqual({
      Supervisor: "lead",
      Chief: "peer",
      Builder: "supervisor",
    });
  });

  it("does not guess a new company supervisor when the current one gets another role", () => {
    expect(slpcRolesOf(bots("Chief", "Builder", "Research"), { Chief: "peer" }, CHIEF)).toEqual({
      Chief: "peer",
      Builder: "lead",
      Research: "peer",
    });
  });

  it("keeps a chosen lead when a bot named Lead joins later", () => {
    expect(slpcRolesOf(bots("Chief", "Builder", "Lead"), { Builder: "lead" }, NONE)).toEqual({
      Chief: "peer",
      Builder: "lead",
      Lead: "peer",
    });
  });
});
