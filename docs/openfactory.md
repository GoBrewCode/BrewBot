# Agent factory check

The Agent factory page runs the OpenFactory audit on one project folder and shows the report. It is
local-only: the audit reads the folder on the computer that runs BrewBot, and the page shows only on
the local server, never on a joined server.

## Use it

1. Open **Agent factory** in the pages rail on your own computer.
2. Choose **Check a folder** and pick the project folder. The app runs the pinned checker
   (`github:AgentlyLabs/OpenFactory#v1.30.0`) on that folder; nothing in the folder is written or
   changed.
3. Read the report: one row per criterion, with pass, fail, ask or skip, and the file and line that
   the audit found as evidence.
4. Open an earlier check in **Earlier checks** to see its report again, or run **Check again**.

## Reading the report

- **Pass** — the criterion holds, with the evidence listed.
- **Fail** — a problem or a missing thing. The findings list what, sorted problems first, then
  missing, ask and warnings.
- **Ask** — the thing lives outside the repo, like a schedule in a person's account, a tool in a
  connected service, or a calendar that the audit cannot see. You answer it in the `.openfactory.json`
  file in the folder, with what you looked at and the day. An answer expires after 180 days, so
  someone looks again.
- **Skip** — a row that the team answered as not applying, which also counts as met.

`met` counts the pass and skip rows; the badge shows whether the folder meets the standard.

## Where things live

| Part | Path |
| --- | --- |
| Report shape and decode | `packages/ui/src/features/openfactory/openfactory-model.ts` |
| Report view | `packages/ui/src/features/openfactory/OpenFactoryView.tsx` |
| Runs controller | `src/renderer/src/features/openfactory/openfactory-runs.ts` |
| Page | `src/renderer/src/features/openfactory/OpenFactoryPage.tsx` |
| IPC handlers | `src/main/ipc/openfactory-handlers.ts` |
| Checker runner | `src/backend/openfactory/openfactory-runner.ts` |
| Run history store | `src/backend/openfactory/openfactory-store.ts` |

## Limits

- The check reads a folder on this computer only; the page hides on a joined server.
- The report is kept as the checker answered it, newest 100 runs in the local database. The renderer
  explains it; the backend does not interpret it.
