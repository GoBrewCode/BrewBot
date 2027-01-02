import { defineMessages } from "../../message";

export const messages = defineMessages("factoryReview", {
  "factoryReview.heading": "#{id} {title}",
  "factoryReview.route": "{agent} → branch {branch} → {mainBranch}",
  "factoryReview.close": "Close review",
  "factoryReview.loading": "Loading the review…",
  "factoryReview.error.title": "The review could not be loaded.",
  "factoryReview.retry": "Retry",
  "factoryReview.error.action": "BrewBot could not finish this action. Try again.",
  "factoryReview.pending": "Sending…",
  "factoryReview.notice.stale": "The change has new commits. Review them, then approve again.",

  "factoryReview.checks.label": "Checks",
  "factoryReview.tests.passed": "Tests passed",
  "factoryReview.tests.failed": "Tests failed",
  "factoryReview.tests.running": "Tests running",
  "factoryReview.tests.none": "No tests yet",
  "factoryReview.tests.unavailable": "Tests could not run",
  "factoryReview.reviewed": "Reviewed by {name}",
  "factoryReview.conflicts.none": "No conflict with {mainBranch}",
  "factoryReview.conflicts.unchecked": "Conflicts not checked",
  "factoryReview.conflicts.some": {
    one: "{count} file is in conflict with {mainBranch}",
    other: "{count} files are in conflict with {mainBranch}",
  },

  "factoryReview.criteria.label": "Criteria",
  "factoryReview.criteria.met": "met",
  "factoryReview.criteria.notMet": "not met",
  "factoryReview.criteria.unchecked": "not checked",
  "factoryReview.criteria.evidence": "evidence: {evidence}",

  "factoryReview.files.label": "Files",
  "factoryReview.files.none": "No files changed.",
  "factoryReview.files.binary": "This is a binary file. Open it in another app to see the change.",
  "factoryReview.files.tooLarge": "The diff is too large to show here. Open the file in another app.",
  "factoryReview.files.open": "Open in app",
  "factoryReview.diff.label": "Diff of {path}",
  "factoryReview.diff.added": "Added:",
  "factoryReview.diff.removed": "Removed:",

  "factoryReview.commits.label": "Commits",
  "factoryReview.commits.none": "No commits yet",
  "factoryReview.comments.label": "Review by {name}",
  "factoryReview.comments.none": "No review comments.",

  "factoryReview.stats.commits": {
    one: "{count} commit",
    other: "{count} commits",
  },
  "factoryReview.stats.lines": "+{added} −{removed}",
  "factoryReview.stats.tokens": "{tokens} tokens",

  "factoryReview.sendBack.button": "Send back with reason",
  "factoryReview.sendBack.title": "Send this task back?",
  "factoryReview.sendBack.description":
    "Say what needs to change. The bot gets your reason and the task returns to Doing.",
  "factoryReview.sendBack.reason": "Reason",
  "factoryReview.sendBack.required": "Write a reason before sending the task back.",
  "factoryReview.sendBack.confirm": "Send back",
  "factoryReview.sendBack.remember": "Remember for the whole project",
  "factoryReview.sendBack.ruleLabel": "Rule to remember",
  "factoryReview.sendBack.ruleRequired": "Write the rule, or untick the box.",
  "factoryReview.sendBack.ruleTooLong": "Shorten the rule to {limit} characters. It is not cut for you.",

  "factoryReview.approve.pushButton": "Approve & push",
  "factoryReview.approve.mergeButton": "Approve & merge",
  "factoryReview.approve.markDoneButton": "Mark done",
  "factoryReview.approve.markDoneTitle": "Mark {branch} as done?",
  "factoryReview.approve.markDoneDescription":
    "This task has no commits, so nothing is merged into {mainBranch}. The task moves to Done.",
  "factoryReview.conflict.button": "Hand conflict to the bot",
  "factoryReview.conflict.reason":
    "Resolve the merge conflict with {mainBranch} in these files: {files}. Then commit the fix and send the task for review again.",
  "factoryReview.copy.kept": "Work copy kept",
  "factoryReview.copy.size": "{megabytes} MB on disk",
  "factoryReview.copy.delete": "Delete work copy",
  "factoryReview.copy.deleteTitle": "Delete the work copy of this task?",
  "factoryReview.copy.deleteDescription":
    "The folder and its branch are removed from this computer. Commits that are not on {mainBranch} are lost.",
  "factoryReview.copy.deleteConfirm": "Delete",
  "factoryReview.approve.pushTitle": "Push {branch} to {mainBranch}?",
  "factoryReview.approve.mergeTitle": "Merge {branch} into {mainBranch}?",
  "factoryReview.approve.pushDescription":
    "The latest {mainBranch} is merged in, tests run again, and then the change is pushed. Nothing is pushed if a step fails.",
  "factoryReview.approve.mergeDescription":
    "The latest {mainBranch} is merged in and tests run again. The change is merged on this computer only.",
  "factoryReview.approve.commit": "{count} commits · commit {sha}",

  "factoryReview.disabled.conflicts": {
    one: "{count} file is in conflict. Ask the bot to resolve it first.",
    other: "{count} files are in conflict. Ask the bot to resolve them first.",
  },
  "factoryReview.disabled.testsFailed": "Tests failed. Send the task back.",
  "factoryReview.disabled.testsRunning": "Tests are still running.",
});
