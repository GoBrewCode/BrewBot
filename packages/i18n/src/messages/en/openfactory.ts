import { defineMessages } from "../../message";

export const messages = defineMessages("openfactory", {
  "openfactory.page.title": "Agent factory",
  "openfactory.run.button": "Check a folder",
  "openfactory.run.running": "Checking…",
  "openfactory.run.failed": "The OpenFactory check failed.",
  "openfactory.empty.title": "No check has run yet.",
  "openfactory.empty.hint":
    "Pick a project folder to see how it meets the nine criteria of the agent factory standard.",
  "openfactory.summary.meets": "Meets the standard",
  "openfactory.summary.gaps": "Has gaps",
  "openfactory.summary.score": "{score} criteria met",
  "openfactory.summary.tool": "Checked with OpenFactory {tool}",
  "openfactory.table.criterion": "Criterion",
  "openfactory.table.state": "State",
  "openfactory.table.evidence": "Evidence",
  "openfactory.state.pass": "Pass",
  "openfactory.state.fail": "Fail",
  "openfactory.state.ask": "Ask",
  "openfactory.state.skip": "Skip",
  "openfactory.level.problem": "Problem",
  "openfactory.level.missing": "Missing",
  "openfactory.level.ask": "Ask",
  "openfactory.level.warn": "Warning",
  "openfactory.answered.prefix": "Answered outside the repo:",
  "openfactory.answered.on": "on {on}",
  "openfactory.ask.explain":
    "“Ask” means the thing lives outside the repo, like a schedule in a person's account or a tool in a connected service, so the check cannot see it.",
  "openfactory.ask.answerHow":
    "You answer these in the .openfactory.json file in the folder, with what you looked at and the day.",
  "openfactory.ask.note": "Answered in .openfactory.json; the answer expires after 180 days.",
  "openfactory.history.title": "Earlier checks",
  "openfactory.history.rerun": "Check again",
});
