### Changed

- BrewBot has a new 3D cartoon look on every page: soft clay blocks, rounder corners, a plum dark theme, a cream light
  theme and orange main buttons.
- BrewBot has a new icon and logo: a plush cat in an avocado, made of the same fur as your bots. Green is now the default logo color.

### Added

- Your SLPC team stands on a stage above the channel chat. The height shows the role, a speech bubble shows the current
  task, and a click on a bot tags it.
- Harness shows a podium for each state. A higher podium has more tasks, and a click shows only those tasks.
- You can hide the stage in both places.
- Your SLPC company can have many departments. **New department** on the Team tab of Harness makes a channel with its own
  Lead, Peers and QC.
- The company always has a Chief of staff bot, which leads every department. It sends each goal to the right
  department, follows the work and reminds bots of stalled work.
- **New goal** on the Harness page can go to the Chief of staff, which gives it to the right department.
- The company chart shows the progress, the blocked work and the waiting approvals of each department.
- The Dashboard opens with the Office stage, and Harness shows a 3D key for each state. It shows which bots work, which are idle and which need your answer. A click opens
  the chat.
- The Dashboard shows the three bots that finished the most work in the last 7 days on a podium.
- Harness shows **Interrupted** on a work item whose task stopped when BrewBot closed, with a **Resume** button. An item can be dropped with **Drop item**, which keeps its history, and a department can be archived. Removing a member or archiving a department asks for confirmation first.
- Harness shows the tokens and the cost of a work item in its detail, added from all the turns of its tasks.

- The sidebar lists your channels as **Projects**, each with **Chat**, **Work** and **Threads**. **All work** shows a card
  for each project. A click on a card opens the work of that project.
- Harness shows only the states that have items. The type, role, parent and assignee filters are behind **Filters**.
- The Office is a canvas with a panel on the right. Drag a department to move it, drag a bot from the panel into a
  department to add it, and drag from a bot to a bot of another department to connect them. The result of the first
  department is the input of the next one. A click on a line shows the work, **Run** and the result of each step.
- A team needs a Supervisor, a Lead, a Peer and a QC before it takes a new goal. **Add missing bots** makes the bots that
  are missing.
- **Threads** of a project lists its open threads and starts a new one.
- The Workflows page starts with ready-made workflows. **Plan, build, check** passes work through three bots.
- An owner or admin of a joined server can use Office, Work and Harness of that server. The server must also be on this
  version.
- **Invite people** is in the header and the right-click menu of a channel. An email invitation also gives a link that you
  can copy.
- The default bot, the Chief of staff, has a star in the sidebar.
- The rail has an **Office** page. It shows who leads whom, from the Chief of staff to the departments and their bots. It replaces
  the **Org chart** button of Harness.
- Channel settings has the **Auto accept** switch and a **Channel team** row, which opens the 3D stage, the roles and
  **New bot**.
- Each bot in the sidebar shows its departments under its name. The Office chart shows the department name above each team.
- Right-click a message in a channel and select **Open thread** to continue it beside the chat. Its replies stay in the
  thread, and the message shows how many it has.
- The filter above the chat of a channel shows **Everyone** or only the **Supervisor** of the team.
- Type `/` or `@` in a message box to pick a skill. `$` continues to work. In a channel, the list shows only the skills
  of the plugins that you added to that channel.

### Removed

- The chat of a channel no longer shows the **New goal** bar and the 3D stage. Goals and plans are in **Work**, and the
  stage is in **Channel team**.
- The sidebar no longer shows the **Your agents, in Chrome** card.

### Fixed

- The light theme, the attachment picker and copied message formatting work again. A rename had
  separated the names that these parts use.
