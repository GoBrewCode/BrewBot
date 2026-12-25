### Added

- Reply in the thread of a work item. The bot of that item reads your message and continues the same work.
- Harness tags you when work waits and no bot continues it: QC gave no verdict, the channel has no QC, the Lead did not
  close the item, or a goal was not split. It also tags you when a split goal is ready for your approval.
- A channel with more than one Peer gives new work to the Peer with the fewest open items, and shares checks between its
  QC bots. The Team view shows how many open items each member has.
- Search in Harness finds an item by its number, and by words in its title, description or acceptance criteria.

### Fixed

- An item that you edit during rework starts again after you approve it. Before, it stayed linked to the cancelled work.
- An item that you edit after the work is finished waits for your approval again. Before, it could not go on.
- When you answer a bot that asked a question, its finished work goes to QC. Before, Harness asked the old question again.
- The message about a blocked item gives the newest reason, not an old one.
- A parent item continues when you move its last open child item to another parent.
- A long result with emoji keeps its requirement IDs, and a long QC verdict can be sent again without an error.
- The messages of a work item stay in its thread after you continue the work from the chat.
- Harness shows the last page when the open page has no items, and removes an error when the next read works. The error of
  one item no longer shows on another item.
