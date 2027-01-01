---
name: Fix a bug
does: from a report to a fix that holds
starts: something does not do what it should, like a report, a failed check or an error in the logs
done: the cause is gone, a test holds it, and the fix was seen working
---
# Fix a bug

## See it fail
- By: builder

Reproduce it, and write a test that fails because of it. Can't reproduce it? Say what you tried,
and never guess a fix.

## Fix
- By: builder
- Asks: the person, when the fix changes what the product promises

Find the cause, not the place where it shows, and look for the same mistake elsewhere. Make the
smallest change that removes the cause, then run the narrowest check.

## Review
- By: reviewer
- Next: fix, when a finding breaks something
- Next: merge, when nothing is open

## Merge
- By: lead
- Uses: check
- Asks: the person, when it touches user data, a migration that deletes data, security, or access
- Next: end

Merge only when the review passes, CI is green, and the second-agent review has no open blocker.
