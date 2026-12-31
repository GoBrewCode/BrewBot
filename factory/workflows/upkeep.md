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
- Next: end, when nothing new was found
- Next: fix, when something was found

Run the broad checks the ordinary flow skips: the full test suite, the dead-code report, and the
docs check. Compare against the last run. Report only what is new.

## Fix
- By: builder
- Next: review, always

Fix the small things directly, one pull request each. Write everything bigger down as a work item
for a person to approve. A fix that touches a frozen contract, a migration, or a released schema is
never small.

## Review
- By: reviewer
- Next: fix, when a finding breaks something
- Next: merge, when nothing is open

One review per pull request, by a session that wrote none of it. Merge follows the
[feature workflow](feature.md): review, CI, and the second-agent review all green first.

## Merge
- By: lead
- Uses: check
- Asks: the person, only when something under "Ask first" in `AGENTS.md` is touched
- Next: end
