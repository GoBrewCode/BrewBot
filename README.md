> **BrewBot** is a modified version of [OpenBot](https://github.com/openbot-hub/openbot),
> Copyright 2026 Synthetify Labs spółka z ograniczoną odpowiedzialnością, under the
> [PolyForm Noncommercial License 1.0.0](licenses/LICENSE). It is not made or endorsed by the OpenBot team.

<p align="center"><img src="build/icon-production.png" alt="BrewBot" width="128"></p>

<h1 align="center">BrewBot</h1>

<p align="center">
  <strong>Run a team of AI agents on your computer.</strong><br>
  Claude Code, Codex, Gemini, Grok and more in one local-first desktop app.
</p>

<p align="center">
  <a href="https://github.com/GoBrewCode/BrewBot/releases/latest"><strong>Download</strong></a>
  &nbsp; · &nbsp;
  <a href="docs/reference.md">Full documentation</a>
  &nbsp; · &nbsp;
  <a href="docs/ARCHITECTURE.md">Architecture</a>
</p>

<p align="center"><img src="docs/store-assets/readme/harness.webp" alt="The work of a project: bots on a podium for each state, and the list of items below" width="900"></p>

> [!WARNING]
> Agents have full access to your computer: they read and change files, run commands and use the network
> without asking each time. Run only agents and tasks you trust, and keep backups.

## What you can do

### Give a team one task

Each project is a group chat with several bots. Write what you need. The Lead divides the work, the Peers
do it and QC checks the result. You approve the plan before the work starts.

<p align="center"><img src="docs/store-assets/readme/channel.webp" alt="A project chat where a Lead gives a fix to one bot and the check to another" width="900"></p>

### See who works for whom

The **Diagram** of Agent factory shows every project and its bots. On a joined server, the **Office** shows the same. Drag a bot into a project to add it. Drag from a bot
to a bot of another project to connect them: the result of the first is the input of the next.

<p align="center"><img src="docs/store-assets/readme/office.webp" alt="The Office with a Chief of staff, two departments and their bots" width="900"></p>

### Get answers on a dashboard

Your bots build pages from their work, and show what needs your OK.

<p align="center"><img src="docs/store-assets/readme/dashboard.webp" alt="A dashboard with numbers, charts and items that wait for approval" width="900"></p>

### More

- **Bots**: each bot has its own chat, model, instructions, memory and folder.
- **Agent factory**: a project is a folder on your computer. Your bots split a goal into tasks and do each one in
  its own copy, and you review the result before it is pushed. See [Projects](docs/projects.md).
- **Shared work**: send an invite link, and another person joins your server from their own BrewBot, on the same
  Wi-Fi or through Tailscale. An admin can use Office, Work and Harness there. See
  [Invite people](docs/direct-invite.md).
- **Phone chat**: use your bots from the browser of your phone, on the same Wi-Fi or through Tailscale. It is
  off until you turn it on. See [Phone chat](docs/phone-chat.md).
- **Workflows and Schedule**: connect steps on a canvas, and run work at set times.
- **Plugins and skills**: add a plugin from a GitHub link or a folder. Type `/` or `@` in a chat to pick a skill.
- **Browser and Computer Use**: bots can use a built-in browser and, if you allow it, your apps.

## Install

Get the file for your computer from [Releases](https://github.com/GoBrewCode/BrewBot/releases/latest).

| Computer | File |
| --- | --- |
| Mac with Apple silicon (M1 or newer) | `BrewBot-<version>-arm64.dmg` |
| Mac with Intel | `BrewBot-<version>-x64.dmg` |
| Windows 10 or newer, x64 | `BrewBot-<version>-x64.exe` |
| Linux, x64 | `BrewBot-<version>-x86_64.AppImage` |

The files are not signed with a paid certificate, so the system warns you the first time:

- **macOS**: drag BrewBot to Applications and open it once. Then open **System Settings → Privacy & Security**
  and select **Open Anyway**.
- **Windows**: in the SmartScreen window, select **More info**, then **Run anyway**.
- **Linux**: run `chmod +x BrewBot-*.AppImage`, then start the file. On Ubuntu 23.10 or newer, see
  [the AppArmor step](docs/reference.md#linux).

`SHA256SUMS.txt` in each release has the checksums. BrewBot does not update itself: to update, install the
newer file over the old one. Your data stays.

## Start

1. Open BrewBot (no sign-in needed) and connect a provider, for example Claude Code or Codex, with your own account.
2. Create bots with **+ → New agent**.
3. Create a project with **+** next to **Projects**, select the bots and turn on **SLPC team**. A team needs a
   Supervisor, a Lead, a Peer and a QC. **Add missing bots** in the Office makes the ones you do not have.
4. Open **Work** in the project and select **New goal**. Approve the plan, then follow the work there.

## Develop

You need [Bun](https://bun.sh) 1.4.2 and Node.js 24.

```bash
git clone https://github.com/GoBrewCode/BrewBot.git
cd BrewBot
bun install
bun run dev
```

| Command | Purpose |
| --- | --- |
| `bun run dev` | Start the app with its local services |
| `bun run test:desktop` | Run the desktop tests |
| `bun run check:desktop:static` | Lint, typecheck and build |
| `bun run dist:mac`, `dist:win`, `dist:linux` | Build an installer into `dist/` |

The [command reference](docs/reference.md#commands) lists the rest.

| Folder | Contents |
| --- | --- |
| `src/main`, `src/preload`, `src/renderer` | The Electron app |
| `src/backend` | Agents, channels, harness and database |
| `packages/` | Shared code: UI, contracts, translations |
| `resources/` | Files that ship in the app, with the built-in SLPC plugin |
| `apps/`, `remote/`, `docker/` | Account API, mobile app, extensions and self-hosting |

`src/main` and `src/backend` have one folder for each feature: see the
[folder tables](docs/architecture/structure.md#main-process-and-backend-folders).

To publish a release, set the version in `package.json` and push the tag `v<version>`. GitHub Actions builds
the installers and publishes them.

## License

[PolyForm Noncommercial License 1.0.0](licenses/LICENSE): personal and other noncommercial use only. See
[NOTICE](licenses/NOTICE) for attribution and third-party notices.
