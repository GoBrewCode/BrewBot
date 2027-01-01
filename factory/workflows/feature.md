---
name: Build a feature
does: from an approved work item to a merged change
starts: a person approves a work item
done: review and CI are green, no second-agent finding is open, and the item is closed
---
# Build a feature

## Build
- By: builder

Branch `feature/<date>-<name>` from `main`, in the builder's own worktree. One work item per pull
request, small, with its test and the release note. Follow the repository guidance for checks: run
only the narrowest ones, leave the broad ones to CI.

## Review
- By: reviewer
- Next: build, when a finding breaks something
- Next: merge, when nothing is open

Check the change against each acceptance criterion of the work item. CI runs a second-agent review
of every change on its own; a blocker finding there stops the merge until it is fixed or withdrawn
with evidence.

## Merge
- By: lead
- Uses: check
- Asks: the person, when it touches user data, a migration that deletes data, security, or access
- Next: end

Merge only when all three hold: the review passes, CI is green, and the second-agent review has no
open blocker. One pull request at a time per file: rebase the later one and run its tests again.
