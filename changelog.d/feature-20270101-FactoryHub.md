### Added

- Agent factory now runs your projects on this computer. Each task gets its own git copy of the project, a bot works in it, and you review the result before anything reaches the main branch. Approve lands the task on main; Send back with a reason returns it to the bot. A remote receives the change as a normal push, never a forced one.
- Team, Work, Plan, Checks, Rules, History and Settings sections for each project, with the Cards, Diagram and Schedule views on the page.

### Changed

- On this computer the Agent factory page replaces the Harness page in the pages rail. On a joined server, Harness and Office stay as they were.
- Removing a bot from a team asks first and lists the bot's open tasks. Removing it from the diagram asks first too, and Esc cancels a drag.

### Fixed

- The Skills page responded to no clicks on some layouts. Its buttons work now.
- A failed team change showed nothing. It shows the error now, and the bot stays in the team.
- The window's Back button could sit under a project's Back button, so a click sent you to the previous page. Both work now.
