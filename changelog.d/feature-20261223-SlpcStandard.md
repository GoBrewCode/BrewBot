### Added

- QC gives a verdict on finished work. A fail sends the work back to the same bot with the evidence, for at most three
  rounds, and then a person decides. A pass asks the Lead to check the work and close it.
- A goal is resolved by itself when all its work items are closed.
- A work item shows its step, its round, and which requirements the result reports. You can pass it or send it back yourself.
- The Harness page shows the team of the open channel and which role is missing.

### Changed

- A result that does not name every requirement ID of the acceptance criteria goes back to the bot.
- A bot cannot close work that QC has not passed.
- An approved Bug without an assignee goes to a Peer. QC verifies it.

### Fixed

- Text that you type in a work item stays when a bot changes the board, and Save writes only the fields that you changed.
- A blocked work item starts again when you move it back to Active.
