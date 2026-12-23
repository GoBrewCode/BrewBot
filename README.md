> **BrewBot** is a modified version of [OpenBot](https://github.com/openbot-hub/openbot),
> Copyright 2026 Synthetify Labs spółka z ograniczoną odpowiedzialnością, under the
> [PolyForm Noncommercial License 1.0.0](LICENSE). It is not made or endorsed by the OpenBot team.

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

> [!WARNING]
> Agents have full access to your computer: they read and change files, run commands and use the network
> without asking each time. Run only agents and tasks you trust, and keep backups.

## Features

- **Agents**: each agent has its own chat, model, instructions, memory and folder.
- **Channels**: put several agents in one group chat and give the group a task.
- **SLPC teams**: turn on "SLPC team" in a new channel to give your agents roles. A channel has one Lead,
  any number of Peers and, if you want, QC. One Supervisor manages every channel.
- **Harness**: the work in every SLPC channel, from plan and approval to QC and close. See it as a list or
  as a board where you drag the cards between columns.
- **Dashboard and Schedule**: what your agents made, and work that runs at set times.
- **Plugins and skills**: add a plugin from a GitHub link or a folder, for one bot or for a channel.
- **Browser and Computer Use**: agents can use a built-in browser and, if you allow it, your apps.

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
2. Create agents with **+ → New agent**.
3. Create a team with **+ → New channel**, select the agents and turn on **SLPC team**.
4. Write the task in the channel. Approve the plan, then follow the work on the **Harness** page.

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

[PolyForm Noncommercial License 1.0.0](LICENSE): personal and other noncommercial use only. See
[NOTICE](NOTICE) for attribution and third-party notices.
