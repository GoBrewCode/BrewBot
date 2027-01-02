# Projects and the agent factory

A project is a folder of code that BrewBot works on with its bots. The Agent factory page lists the
projects of this computer, and the project page holds the work: goals, tasks, the plan, checks, rules,
the team, history and settings. Each task runs in its own git worktree, and a person reviews the result
before anything lands on the main branch. The page shows only on the local server, like the
[agent factory check](openfactory.md).

## Use it

1. Open **Agent factory** in the pages rail. **Add project** picks a folder. BrewBot checks that the
   folder is a Git repository that is not a bare repository, the home folder or a folder BrewBot uses
   itself. A refused folder is named with its reason.
2. Open the project. The sections are **Work**, **Plan**, **Checks**, **Rules**, **Team**, **History**
   and **Settings**. **Work** shows the tasks as a board: To do, Doing, Needs you and Done.
3. Drag a task to **Done** only after it has been reviewed. A drag that BrewBot refuses says why:
   "Nothing to review yet." for a task without a review, or "BrewBot is running this task. Stop it
   first." for a running one. Both cards stay where they were.
4. A task in **Needs you** has a review. Open **Review**, read the report and the changed files, then
   choose:
   - **Approve** lands the task on the main branch (see below).
   - **Send back with reason** returns the task to its bot. The reason is required. If the send fails,
     the page keeps the reason you typed and shows the error.
   - **Edit** opens the file in an editor, and **Edit another file** finds any other text file of the task.
     You change the task's work copy, not the project folder. **Save and check** makes one commit, runs the
     tests and the review again, and only then can you approve. The review marks that commit "Edited by you".
     If the task goes back to its bot, the bot gets the list of the files you edited and is told to keep
     your changes. Text files up to 1 MB can be edited, and only while the task waits for you. If a file
     changed on disk after you opened it, BrewBot refuses the save and keeps your text. Links and files in
     `.git` cannot be edited.
5. **Team** adds and removes bots. Removing a bot asks first and lists its open tasks. A removal that
   fails shows its error and the bot stays in the team.
6. **Schedule** on a project card, or the **Schedule for <project>** button, opens the routines of that
   project, with a chip that shows the filter; its × clears the filter.
7. **Diagram** shows the team as an organisation chart. The chief of staff stands above all projects: the bot you
   chose, or else a bot titled or named Chief of staff. A chief you choose joins every project. Drag a bot from the panel to move it. Press Esc
   during a drag to cancel it. Removing a bot from the chart asks first.
8. **Auto accept** in **Settings** skips your approval of a plan: the tasks of a plan start by themselves.
   Other tasks still wait for you, and every landing needs **Approve**.
9. **Work without me** in **Settings** lets the project work on its own for 1, 2, 4 or 8 hours. Until then,
   plans start by themselves, and a task that stops with a problem is tried again after 1, 10 and 30 minutes.
   A task that you stopped is not tried again. At the end, or when you press **Stop**, no new task starts;
   tasks that run finish their turn, and planned tasks that did not start wait for your approval again.
   Landing, pushing and questions from a bot always wait for you. BrewBot must stay open.

## Threads and worktrees

- A **thread** is one bot working on one task. **Threads 2/4** in the project header means two of
  the project's four thread slots are running. The limit is set in **Settings** (1 to 64, default 4).
- Each run gets its own git worktree, created from the main branch when the task opens. The folder is
  `project-tasks/<project id>/<task id>` under the app's data folder, and the branch is
  `task/<task id>-<title>`. The project folder itself is not where the bot works.
- A run that is sent back keeps its worktree, and its round goes up (**Round 2 of 3**).
- A worktree can be removed only when its run is not running. Removing it deletes the task's copy
  with its uncommitted changes. The project folder is not touched.
- Deleting the project's channel stops its bots and removes the task worktrees that have no uncommitted
  changes. Every branch stays.

## Review and push

Approving a task lands it in four steps:

1. BrewBot merges the task branch into a temporary detached worktree on top of the current main branch.
2. The project's test command runs there, in the sandbox and without the app's environment variables. If
   the tests change the merged commit, or the computer has no sandbox, nothing is pushed.
3. With a remote, BrewBot pushes the new commit to the main branch as a fast-forward. It never
   force-pushes. A refused push shows the remote's reason, for example that the remote protects the
   main branch.
4. Without a remote, and when the main branch is checked out in the project folder, BrewBot moves that
   folder forward with `merge --ff-only`, but only when the folder has no changes. Otherwise it refuses
   with "The main folder has changes or an unfinished merge, so BrewBot did not update it. Clean it up and try again."

Nothing lands without a person pressing **Approve**, and only the reviewed commit can land: a later commit
in the task runs the tests and the review again. Git hooks of the repository do not run during landing
or when a worktree is made, because a bot can change them. Put a check that must run before a push in the project's test command.

## Where things live

| Part | Path |
| --- | --- |
| Project records and runs | SQLite tables `projects`, `project_runs`, `project_commits`, `project_task_edges`, `project_task_plan`, `project_task_holds`, `project_plan_threads`, `project_plan_failures`, `project_task_files` ([migration 0095](../src/backend/migrations/0095-projects.ts)) |
| Tasks (work items) | `slpc_work_items`, from [migration 0088](../src/backend/migrations/0088-slpc-board.ts) |
| Project service, scheduler, approval, review | `src/backend/projects/` |
| Git worktrees, landing, push | `src/backend/project-git/project-git.ts` |
| Project page and sections | `src/renderer/src/features/factory/`, and the shared view in `packages/ui/src/features/factory/` |
| Worktree folders | the app's data folder, `project-tasks/` |

## Limits

- Only the local server shows the page. On a joined server the rail keeps **Harness** and **Office**,
  and those pages are unchanged.
- A provider that answers only one turn at a time makes the chat wait while a project run uses it.
- The planner gives the main bot's tasks to the first other bot in the team.
- Only bots on Claude and Codex can work on project tasks, because BrewBot can block `git push` there. A
  task of another bot waits with the reason.
- The sandbox for tests exists on macOS only. On Windows and Linux a project with a test command cannot land.
- Landing in a repository with Git LFS uploads the objects first. This path is not tried yet.
- Not tried with real provider command-line tools or on Windows.
- A worktree removal discards the uncommitted changes in that worktree.

## Checks

| Script | What it proves |
| --- | --- |
| `bun run test:project-git` | Landing without a remote, and refusals when the main folder has changes or a file was edited during a test |
| `bun run test:project-threads` | A project launch gives a bot only its enabled skills; enabling and disabling take effect on the next launch |
| `bun run test:project-scheduler` | A removed bot's thread stops on the next tick and starts again only with a member |
| `bun run test:project-approval` | Approval with a remote; a commit added after review is refused; a work copy with uncommitted changes is refused; a conflict names the files |
| `bun run test:project-team-history` | Send back and approval write history events with the reason; a refused resume writes nothing |
| `bun run test:project-service` | A git folder becomes one project; a folder that is not git, a subfolder and a repeated folder are handled as the page says |
| `bun run test:project-page` | The page in the preview, with a real mouse and keyboard: team, work, review, skills, diagram, the two Back controls and navigation |
| `bun run test:project-skills` | Each bot sees its own skills in a project workspace, including names with unusual characters |
| `bun run test:project-activity` | The overview, activity and review data of two projects |
| `bun run test:project-rules` | Bots cannot change a project's Rules through channel tools or `set_instructions` |

Two unit tests stay in vitest because they guard protected areas:
`src/backend/migration-tests/projects-migration.test.ts` (the migration) and
`src/main/ipc/project-inputs.test.ts` (inputs from the renderer to the main process).
