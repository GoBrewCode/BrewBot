---
name: Upkeep
does: finds its own work on a schedule, like flaky tests, dead code and stale docs
starts: nothing, it starts on its own once scheduled
done: what it found is fixed or written down as a work item
---
# Upkeep

every: Monday 08:00
until: 18:00
at most: 90 minutes

## Find
- By: builder
- Changes: nothing

Run the broad checks the ordinary flow skips: the full test suite, the dead-code report, and the
docs check. Compare against the last run. Report only what is new.

## Fix
- By: builder
- Next: end, when nothing new was found

Fix the small things directly, one pull request each under the [bug workflow](bug.md). Write
everything bigger down as a work item for a person to approve. A fix that touches a frozen
contract, a migration, or a released schema is never small.
