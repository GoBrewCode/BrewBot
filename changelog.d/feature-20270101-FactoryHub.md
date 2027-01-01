### Added

- Agent factory now runs your projects on this computer. Each task gets its own git copy of the project, a bot works in it, and you review the result before anything reaches the main branch. Approve lands the task on main; Send back with a reason returns it to the bot. A remote receives the change as a normal push, never a forced one.
- Team, Work, Plan, Checks, Rules, History and Settings sections for each project, with the Cards, Diagram and Schedule views on the page.
- **Auto accept** in a project's Settings starts the tasks of a plan without your approval. Landing still needs you.
- **Skills** page in the left rail: every skill with the bots that have it, and each bot with its skills. Add a skill from the library, GitHub or a folder, or write one.
- The left rail can be made wider to show the names of the pages.

### Changed

- On this computer the Agent factory page replaces the Harness page in the pages rail. On a joined server, Harness and Office stay as they were.
- Removing a bot from a team asks first and lists the bot's open tasks. Removing it from the diagram asks first too, and Esc cancels a drag.
- Schedule is a view of Agent factory on this computer. Each project has a button that opens its own schedule.
- Adding or updating a plugin now shows what it loads before anything is installed: the skills, the files of each skill, the runnable files a bot could run, and the hooks, commands, agents and MCP servers that BrewBot does not load. An update also names the groups and bots that use the plugin, and installs exactly the content that was previewed.
