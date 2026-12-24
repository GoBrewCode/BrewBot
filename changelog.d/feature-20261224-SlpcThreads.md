### Added

- In a channel, each work item has its own thread. The chat shows one row for it, with the bot, the step, the round, the
  state and the last result. Select the row to read all its steps, QC and rework beside the chat.
- Show the threads and messages of one bot with the names above the chat.

### Fixed

- A work item with open child items waits for them. Before, it went to QC too early and lost its rework rounds.
