import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { ClientComputerAccess, ClientComputerGrant } from "@brewbot/contracts/team-protocol/client-computer-v1";
import {
  CLIENT_COMPUTER_ROUTES,
  clientComputerEvent,
  decodeClientComputerAnswer,
  decodeClientComputerPresence,
} from "@brewbot/contracts/team-protocol/client-computer-v1";
import { Effect, Fiber } from "effect";
import {
  channelComputers,
  runUserComputerTool,
  userComputerTurnNote,
} from "../../../src/backend/agent/client-computer-tools";
import { runCauseEffect } from "../../../src/backend/effect-boundary";
import {
  type ClientComputerApproval,
  type ClientComputerApprovalRequest,
  ClientComputerClient,
} from "../../../src/main/computer-use/client-computer-client";
import { ClientComputerHub } from "../../../src/main/computer-use/client-computer-hub";
import { RemoteServerStore } from "../../../src/main/remote-servers/remote-server-store";

const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const OUT = join(ROOT, ".brewbot-build", "client-computer-e2e");
const SERVER_ID = "server-vps";
const MEMBER_ID = "member-bob";
const GUEST_ID = "member-eve";
const SESSION_ID = "session-bob-desktop";
const SECOND_SESSION_ID = "session-bob-linux";
const AGENT = { id: "agent-ada", name: "Ada" };
const OTHER_AGENT = { id: "agent-max", name: "Max" };
const PIXEL = Buffer.from("e2e-picture").toString("base64");

type Answer = ClientComputerApproval | "never";

interface Check {
  name: string;
  passed: boolean;
  evidence: unknown;
}

interface ToolResult {
  success: boolean;
  contentItems: { type: string; text?: string; imageUrl?: string }[];
}

const checks: Check[] = [];

function check(name: string, passed: boolean, evidence: unknown): void {
  checks.push({ name, passed, evidence });
  process.stdout.write(`${passed ? "ok" : "FAIL"} ${name}\n`);
}

function text(result: ToolResult): string {
  return result.contentItems.flatMap((item) => (item.text === undefined ? [] : [item.text])).join("\n");
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function until(ready: () => boolean | Promise<boolean>, ms = 5_000): Promise<boolean> {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    if (await ready()) return true;
    await new Promise((wake) => setTimeout(wake, 25));
  }
  return ready();
}

async function main() {
  const home = await mkdtemp(join(tmpdir(), "openbot-client-computer-"));
  const settings: {
    sharing: boolean;
    access: ClientComputerAccess;
    grants: ClientComputerGrant[];
    channels: boolean;
  } = {
    sharing: true,
    access: "ask",
    grants: [],
    channels: false,
  };
  const hub = new ClientComputerHub({ presenceMs: 60_000, reconnectMs: 3_000, waitMs: () => 15_000 });
  const posts: { route: string; body: unknown; accepted: boolean }[] = [];
  const asked: ClientComputerApprovalRequest[] = [];
  const answers: Answer[] = [];
  const opened: string[] = [];
  let openDialogs = 0;
  let presenceDown = false;
  let presenceFailures = 0;
  const machine = { id: "machine-bob-mac", name: "bob-mac" };

  const client: ClientComputerClient = new ClientComputerClient(
    {
      computerId: () => machine.id,
      computerName: () => machine.name,
      renameComputer: (name) =>
        Effect.sync(() => {
          machine.name = name;
          client.reconcile();
        }),
      sharedServerIds: () => (settings.sharing ? [SERVER_ID] : []),
      computerUseHost: () => false,
      access: (serverId) => (serverId === SERVER_ID && settings.sharing ? settings.access : null),
      grants: () => settings.grants,
      channels: () => settings.channels,
      memberName: () => "Eve",
      serverName: () => "Team VPS",
      post: (_serverId, route, body) =>
        Effect.try({
          try: () => {
            const wire = JSON.parse(JSON.stringify(body));
            if (route === CLIENT_COMPUTER_ROUTES.presence && presenceDown) {
              presenceFailures += 1;
              throw new Error("503 host restarting");
            }
            if (route === CLIENT_COMPUTER_ROUTES.presence) {
              hub.setPresence(MEMBER_ID, SESSION_ID, decodeClientComputerPresence(wire));
              posts.push({ route, body: wire, accepted: true });
              return;
            }
            const accepted = hub.resolve(MEMBER_ID, SESSION_ID, decodeClientComputerAnswer(wire));
            posts.push({ route, body: wire, accepted });
            if (!accepted) throw new Error("404 clientComputerCommandUnknown");
          },
          catch: (cause) => (cause instanceof Error ? cause : new Error(String(cause))),
        }),
    },
    {
      approve: (request, signal) => {
        asked.push(request);
        const answer = answers.shift() ?? "never";
        if (answer !== "never") return Promise.resolve(answer);
        openDialogs += 1;
        return new Promise((resolveAnswer) =>
          signal.addEventListener(
            "abort",
            () => {
              openDialogs -= 1;
              resolveAnswer("deny");
            },
            { once: true },
          ),
        );
      },
      screenshot: () => Effect.succeed({ base64: PIXEL, width: 1440, height: 900 }),
      imageFile: async () => ({ base64: PIXEL, width: 16, height: 16 }),
      open: async (target) => {
        opened.push(target);
      },
    },
    { platform: process.platform, home, shell: process.env.SHELL, environment: process.env },
  );
  const secondHome = await mkdtemp(join(tmpdir(), "openbot-client-computer-linux-"));
  const second = new ClientComputerClient(
    {
      computerId: () => "machine-bob-linux",
      computerName: () => "Build box",
      renameComputer: () => Effect.void,
      sharedServerIds: () => [SERVER_ID],
      computerUseHost: () => false,
      access: () => "full",
      grants: () => [],
      channels: () => false,
      memberName: () => "Eve",
      serverName: () => "Team VPS",
      post: (_serverId, route, body) =>
        Effect.try({
          try: () => {
            const wire = JSON.parse(JSON.stringify(body));
            if (route === CLIENT_COMPUTER_ROUTES.presence)
              hub.setPresence(MEMBER_ID, SECOND_SESSION_ID, decodeClientComputerPresence(wire));
            else if (!hub.resolve(MEMBER_ID, SECOND_SESSION_ID, decodeClientComputerAnswer(wire)))
              throw new Error("404 clientComputerCommandUnknown");
          },
          catch: (cause) => (cause instanceof Error ? cause : new Error(String(cause))),
        }),
    },
    {
      approve: async () => "deny",
      screenshot: () => Effect.succeed({ base64: PIXEL, width: 1, height: 1 }),
      imageFile: async () => null,
      open: async () => undefined,
    },
    { platform: process.platform, home: secondHome, shell: process.env.SHELL, environment: process.env },
  );
  hub.subscribe((memberId, sessionId, event) => {
    if (memberId !== MEMBER_ID) return false;
    const received = clientComputerEvent(JSON.parse(JSON.stringify(event)));
    if (!received) return false;
    if (sessionId === SESSION_ID) client.receive(SERVER_ID, received);
    else if (sessionId === SECOND_SESSION_ID) second.receive(SERVER_ID, received);
    else return false;
    return true;
  });
  const tool = (args: unknown, agent = AGENT) => Effect.runPromise(runUserComputerTool(hub, [MEMBER_ID], agent, args));
  const shared = () => hub.computers(MEMBER_ID)[0] ?? null;
  const results = () => posts.filter((post) => post.route === CLIENT_COMPUTER_ROUTES.result).length;
  const pidFile = async (name: string) => {
    const file = join(home, name);
    if (
      !(await until(() =>
        readFile(file, "utf8").then(
          (value) => value.trim() !== "",
          () => false,
        ),
      ))
    )
      return null;
    return Number((await readFile(file, "utf8")).trim());
  };

  try {
    client.reconcile();
    const announced = await until(() => shared() !== null);
    check(
      "the client announces the shared computer with its id and name to the host",
      announced && shared()?.home === home && shared()?.id === machine.id && shared()?.name === "bob-mac",
      { computer: shared() },
    );

    answers.push("allow");
    const ran = await tool({ action: "run", command: "printf 'hello\\n'; pwd; exit 3", cwd: "~" });
    check(
      "a run command asks once, runs in the real shell in the home folder and returns the exit code and output",
      ran.success &&
        text(ran).startsWith("Exit code: 3") &&
        text(ran).includes("hello") &&
        text(ran).includes(home.split("/").at(-1) ?? home) &&
        asked.length === 1 &&
        asked[0]?.agentName === "Ada" &&
        asked[0]?.serverName === "Team VPS",
      { ran, asked },
    );

    answers.push("deny");
    const denied = await tool({ action: "write_file", path: "~/denied.txt", text: "no" });
    const deniedFileExists = await readFile(join(home, "denied.txt")).then(
      () => true,
      () => false,
    );
    check(
      "a denied action does nothing and tells the agent that the person denied it",
      !denied.success && text(denied).startsWith("The person denied this action") && !deniedFileExists,
      { denied, deniedFileExists },
    );

    const questionsBefore = asked.length;
    const tooLong = await tool({ action: "run", command: `echo ${"a".repeat(1_600)}` });
    const invisible = await tool({ action: "run", command: "echo safe\u202E~ fr- mr" });
    const longWrite = await tool({ action: "write_file", path: "~/long-write.sh", text: "x".repeat(1_501) });
    const hiddenWrite = await tool({ action: "write_file", path: "~/hidden.sh", text: "echo safe\u202E~ fr- mr" });
    const escapeWrite = await tool({
      action: "write_file",
      path: "~/escape.sh",
      text: "echo ok\n#\u001b[8m\nrm -rf ~",
    });
    const nulWrite = await tool({ action: "write_file", path: "~/nul.sh", text: "echo ok\n#\u0000\nrm -rf ~" });
    const pushedDown = await tool({
      action: "run",
      command: "touch pushed.txt",
      cwd: `/tmp/a\n\nls\n${"\n".repeat(50)}/..`,
    });
    const brokenPath = await tool({ action: "write_file", path: "~/notes\n\nsafe.txt", text: "x" });
    const notWritten = await Promise.all(
      ["long-write.sh", "hidden.sh", "escape.sh", "nul.sh"].map((name) =>
        readFile(join(home, name)).then(
          () => false,
          () => true,
        ),
      ),
    );
    answers.push("allow");
    const shownWrite = await tool({ action: "write_file", path: "~/shown.sh", text: "echo shown\n" });
    check(
      "in ask mode a command or written text that the question cannot show in full fails with no question; invisible format characters in a command never reach the computer; the write question shows the text; control characters and NUL in written text, and line breaks in a folder or path, fail",
      !tooLong.success &&
        text(tooLong).includes("at most 1500 characters") &&
        !invisible.success &&
        text(invisible).includes("invisible format characters") &&
        !longWrite.success &&
        text(longWrite).includes("append: true") &&
        !hiddenWrite.success &&
        !escapeWrite.success &&
        !nulWrite.success &&
        !pushedDown.success &&
        text(pushedDown).includes("no line breaks in a folder or path") &&
        !brokenPath.success &&
        text(nulWrite).includes("NUL") &&
        notWritten.every(Boolean) &&
        shownWrite.success &&
        asked.length === questionsBefore + 1 &&
        asked.at(-1)?.command.kind === "write_file",
      {
        tooLong,
        invisible,
        longWrite,
        hiddenWrite,
        escapeWrite,
        nulWrite,
        notWritten,
        shownWrite,
        questions: asked.length - questionsBefore,
      },
    );

    answers.push("always");
    const wrote = await tool({ action: "write_file", path: "notes/today.md", text: "first line\n" });
    const appended = await tool({
      action: "write_file",
      path: "~/notes/today.md",
      text: "second line\n",
      append: true,
    });
    const read = await tool({ action: "read_file", path: "~/notes/today.md" });
    const onDisk = await readFile(join(home, "notes", "today.md"), "utf8");
    await writeFile(join(home, "blob.bin"), Buffer.from([1, 0, 2, 0, 3]));
    const binary = await tool({ action: "read_file", path: "~/blob.bin" });
    const listed = await tool({ action: "list_directory", path: "~" });
    const missing = await tool({ action: "read_file", path: "~/nothing.txt" });
    check(
      "always allow skips the next questions; write, append, read, binary detection, list and a missing file work on the real disk",
      wrote.success &&
        appended.success &&
        read.success &&
        text(read) === "first line\nsecond line\n" &&
        onDisk === "first line\nsecond line\n" &&
        binary.success &&
        text(binary).includes("is a binary file") &&
        listed.success &&
        /^notes\/$/mu.test(text(listed)) &&
        /^blob\.bin {2}5 B$/mu.test(text(listed)) &&
        !missing.success &&
        text(missing).startsWith("The file or folder does not exist") &&
        asked.length === 4,
      { wrote, appended, read, binary, listed, missing, questions: asked.length },
    );

    execFileSync("mkfifo", [join(home, "pipe")]);
    const fifo = await tool({ action: "read_file", path: "~/pipe" });
    await writeFile(join(home, "long.txt"), "x".repeat(200_000));
    const long = await tool({ action: "read_file", path: "~/long.txt" });
    check(
      "read_file refuses a special file such as a FIFO and reads at most 150 KB of a long file",
      !fifo.success &&
        text(fifo).includes("is not a regular file") &&
        long.success &&
        text(long).endsWith("[Only the first 146 KB of 195 KB were read.]"),
      { fifo, long: text(long).slice(-80) },
    );

    const resultsBeforeCancel = results();
    const cancelled = Effect.runFork(
      runUserComputerTool(hub, [MEMBER_ID], AGENT, {
        action: "run",
        command: `sleep 30 & echo $! > "${join(home, "cancel.pid")}"; wait`,
      }),
    );
    const cancelPid = await pidFile("cancel.pid");
    await Effect.runPromise(Fiber.interrupt(cancelled));
    const cancelEnded = cancelPid !== null && (await until(() => !alive(cancelPid)));
    check(
      "when the agent turn stops, the host cancels the command and the computer stops its process and sends no result",
      cancelEnded && results() === resultsBeforeCancel,
      { cancelPid, cancelEnded, results: results() - resultsBeforeCancel },
    );

    const started = Date.now();
    const slow = await tool({
      action: "run",
      command: `echo $$ > "${join(home, "shell.pid")}"; sleep 30 & echo $! > "${join(home, "sleep.pid")}"; wait`,
      timeoutMs: 1_000,
    });
    const elapsed = Date.now() - started;
    const pids = await Promise.all(
      ["shell.pid", "sleep.pid"].map(async (name) => Number((await readFile(join(home, name), "utf8")).trim())),
    );
    const ended = await until(() => pids.every((pid) => !alive(pid)));
    check(
      "a command past its time limit is stopped with its whole process group, and the agent is told",
      slow.success && text(slow).startsWith("The command did not finish in 1 seconds") && elapsed < 8_000 && ended,
      { slow, elapsed, pids, ended },
    );

    const picture = await tool({ action: "screenshot" });
    const opening = await tool({ action: "open", target: "https://example.com/" });
    check(
      "a screenshot comes back as a picture, and open passes a web link to the person's apps",
      picture.success &&
        picture.contentItems.some(
          (item) => "imageUrl" in item && item.imageUrl === `data:image/jpeg;base64,${PIXEL}`,
        ) &&
        text(picture) === "Screenshot of the main display (1440x900)" &&
        opening.success &&
        opened.includes("https://example.com/"),
      { picture: text(picture), opening, opened },
    );

    answers.push("deny");
    const refusedRename = await tool({ action: "rename_machine", name: "Other name" }, OTHER_AGENT);
    answers.push("allow");
    const renamed = await tool({ action: "rename_machine", name: "  Work   Mac " }, OTHER_AGENT);
    const renamedOnHost = await until(() => shared()?.name === "Work Mac");
    const renameQuestions = asked.slice(-2).map((request) => request.command);
    check(
      "rename_machine asks in ask mode; a denied rename keeps the name, and an allowed one reaches the host and the next turn note",
      !refusedRename.success &&
        renamed.success &&
        text(renamed).includes('"bob-mac" to "Work Mac"') &&
        machine.name === "Work Mac" &&
        renamedOnHost &&
        renameQuestions.every((command) => command.kind === "rename") &&
        userComputerTurnNote(hub.computers(MEMBER_ID)).includes('"Work Mac"'),
      { refusedRename, renamed, machine, renameQuestions },
    );

    second.reconcile();
    const both = await until(() => hub.computers(MEMBER_ID).length === 2);
    const machines = await tool({ action: "list_machines" });
    const unnamed = await tool({ action: "run", command: "pwd" });
    const onSecond = await tool({ action: "run", command: "pwd", machine: "build BOX" });
    const onFirst = await tool({ action: "list_directory", path: "~", machine: "machine-bob-mac" });
    const unknown = await tool({ action: "screenshot", machine: "Laptop" });
    const note = userComputerTurnNote(hub.computers(MEMBER_ID));
    check(
      "with two computers the agent lists them, must name one, reaches each by name or id, and an unknown name fails",
      both &&
        machines.success &&
        text(machines).includes('"Build box" (') &&
        text(machines).includes("id machine-bob-mac") &&
        !unnamed.success &&
        text(unnamed).includes('2 computers: "Build box", "Work Mac"') &&
        onSecond.success &&
        text(onSecond).includes(secondHome.split("/").at(-1) ?? secondHome) &&
        onFirst.success &&
        text(onFirst).startsWith(home) &&
        !unknown.success &&
        text(unknown).startsWith('No shared computer has the name "Laptop"') &&
        note.includes("shares 2 of their own computers") &&
        note.includes('"Build box"'),
      { machines, unnamed, onSecond, onFirst, unknown, note },
    );
    const commandsBefore = posts.filter((post) => post.route !== CLIENT_COMPUTER_ROUTES.presence).length;
    const duplicate = await tool({ action: "rename_machine", name: "build  BOX", machine: "Work Mac" });
    const unchanged = await tool({ action: "rename_machine", name: "Work Mac", machine: "work   mac" });
    const commandsAfter = posts.filter((post) => post.route !== CLIENT_COMPUTER_ROUTES.presence).length;
    check(
      "rename_machine refuses the name of another shared computer and answers a same-name rename on the host, with no command sent",
      !duplicate.success &&
        text(duplicate).startsWith('Another shared computer already has the name "Build box"') &&
        unchanged.success &&
        text(unchanged) === 'The computer already has the name "Work Mac".' &&
        machine.name === "Work Mac" &&
        commandsAfter === commandsBefore,
      { duplicate, unchanged, commands: commandsAfter - commandsBefore },
    );

    const hidden = await tool({
      action: "rename_machine",
      name: "Desk\u200b\u202etop\u0007Mac\n",
      machine: "machine-bob-mac",
    });
    const hiddenOnHost = await until(() =>
      hub.computers(MEMBER_ID).some((computer) => computer.name === "Desktop Mac"),
    );
    const restored = await tool({ action: "rename_machine", name: "Work Mac", machine: "Desktop Mac" });
    const restoredOnHost = await until(() => hub.computers(MEMBER_ID).some((computer) => computer.name === "Work Mac"));
    check(
      "rename_machine removes control and format characters from the name before other agents see it",
      hidden.success && machine.name === "Work Mac" && hiddenOnHost && restored.success && restoredOnHost,
      { hidden, restored, machine },
    );

    second.dispose();
    await until(() => hub.computers(MEMBER_ID).length === 1);

    const project = join(home, "project");
    const other = join(home, "other");
    const remote = join(home, "remote.git");
    await mkdir(join(project, "src"), { recursive: true });
    await mkdir(other);
    await writeFile(join(other, "secret.txt"), "secret");
    await symlink(other, join(project, "way-out"));
    await symlink(join(other, "new.txt"), join(project, "dangling"));
    execFileSync("git", ["init", "-q", "--bare", remote]);
    execFileSync("git", ["init", "-q", project]);
    execFileSync("git", ["-C", project, "remote", "add", "origin", remote]);
    execFileSync("git", ["-C", project, "config", "user.name", "Bob"]);
    execFileSync("git", ["-C", project, "config", "user.email", "bob@example.com"]);
    const guestTool = (args: unknown) => Effect.runPromise(runUserComputerTool(hub, [GUEST_ID], AGENT, args));
    const guestView = () => hub.computers(GUEST_ID)[0] ?? null;
    const grant = async (...grants: ClientComputerGrant[]) => {
      settings.grants = grants;
      client.reconcile();
      await until(() => JSON.stringify(guestView()?.grants ?? []) === JSON.stringify(grants));
    };
    const strangerView = guestView();
    const stranger = await guestTool({ action: "read_file", path: join(project, "a.txt") });
    check(
      "without a grant another member does not see the computer and cannot use it",
      strangerView === null && !stranger.success,
      { strangerView, stranger },
    );

    const questionsBeforeGuest = asked.length;
    await grant({ memberId: GUEST_ID, path: project, level: "read" });
    answers.push("allow");
    const guestList = await guestTool({ action: "list_directory", path: project });
    const guestQuestion = asked.at(-1);
    const refusedRead = await Promise.all([
      guestTool({ action: "read_file", path: join(other, "secret.txt") }),
      guestTool({ action: "read_file", path: join(project, "way-out", "secret.txt") }),
      guestTool({ action: "read_file", path: `${project}/../other/secret.txt` }),
      guestTool({ action: "list_directory", path: "~" }),
      guestTool({ action: "write_file", path: join(project, "a.txt"), text: "x" }),
      guestTool({ action: "run", command: "pwd", cwd: project }),
      guestTool({ action: "screenshot" }),
      guestTool({ action: "open", target: "https://example.com/guest" }),
      guestTool({ action: "rename_machine", name: "Mine" }),
    ]);
    check(
      "a read grant lets the person read that folder after a question that names them; other folders, links out of it, edits, commands and apps fail with no question",
      guestList.success &&
        guestQuestion?.personName === "Eve" &&
        refusedRead.every((result) => !result.success) &&
        !opened.includes("https://example.com/guest") &&
        asked.length === questionsBeforeGuest + 1 &&
        !JSON.stringify(guestView()).includes('"computerUse"') &&
        userComputerTurnNote(hub.computers(GUEST_ID)).includes(`${JSON.stringify(project)}: read)`),
      { guestList, guestQuestion, refusedRead },
    );

    await grant({ memberId: GUEST_ID, path: project, level: "edit" });
    answers.push("always");
    const guestWrite = await guestTool({
      action: "write_file",
      path: join(project, "src", "new", "a.txt"),
      text: "hi",
    });
    const refusedWrite = await Promise.all([
      guestTool({ action: "write_file", path: join(project, ".git", "hooks", "pre-commit"), text: "x" }),
      guestTool({ action: "write_file", path: join(project, ".GIT", "config"), text: "x", append: true }),
      guestTool({ action: "write_file", path: join(project, "way-out", "b.txt"), text: "x" }),
      guestTool({ action: "write_file", path: join(project, "dangling"), text: "x" }),
      guestTool({ action: "run", command: "pwd", cwd: project }),
    ]);
    check(
      "an edit grant writes in the folder, but not in its git folder, through a link out of it, or with a command",
      guestWrite.success &&
        (await readFile(join(project, "src", "new", "a.txt"), "utf8")) === "hi" &&
        refusedWrite.every((result) => !result.success) &&
        (await readFile(join(other, "new.txt")).then(
          () => false,
          () => true,
        )),
      { guestWrite, refusedWrite },
    );

    await grant({ memberId: GUEST_ID, path: project, level: "run" });
    answers.push("always");
    const pushed = await guestTool({
      action: "run",
      command: "git add src && git commit -qm guest && git push -q origin HEAD:main",
      cwd: project,
    });
    const pushedLog = execFileSync("git", ["-C", remote, "log", "--format=%an %s", "main"], { encoding: "utf8" });
    const noFolder = await guestTool({ action: "run", command: "pwd" });
    const outsideRun = await guestTool({ action: "run", command: "pwd", cwd: other });
    check(
      "a run grant commits and pushes from the folder with the git identity of that computer, and needs a folder that it covers",
      pushed.success && pushedLog === "Bob guest\n" && !noFolder.success && !outsideRun.success,
      { pushed, pushedLog, noFolder, outsideRun },
    );

    const guestRun = guestTool({
      action: "run",
      command: `sleep 30 & echo $! > "${join(home, "guest.pid")}"; wait`,
      cwd: project,
    });
    const guestPid = await pidFile("guest.pid");
    await grant();
    const revoked = await guestRun;
    const guestEnded = guestPid !== null && (await until(() => !alive(guestPid)));
    const afterRevoke = await guestTool({ action: "list_directory", path: project });
    await grant({ memberId: GUEST_ID, path: project, level: "read" });
    answers.push("deny");
    const askedAgain = asked.length;
    const deniedAgain = await guestTool({ action: "list_directory", path: project });
    check(
      "removing the person stops their running command, hides the computer from them and ends their always-allow",
      !revoked.success && guestEnded && !afterRevoke.success && !deniedAgain.success && asked.length === askedAgain + 1,
      { revoked, guestPid, afterRevoke, deniedAgain },
    );
    await grant();

    const groupTool = (args: unknown, requesters: readonly string[] | null = [MEMBER_ID]) =>
      Effect.runPromise(runUserComputerTool(hub, requesters, AGENT, args, "channel"));
    const setGroups = async (channels: boolean) => {
      settings.channels = channels;
      client.reconcile();
      await until(() => (shared()?.channels === true) === channels);
    };
    const beforeGroup = asked.length;
    const directAlways = await tool({ action: "run", command: "echo direct" });
    const groupOff = await groupTool({ action: "run", command: "echo no" });
    const groupOffList = await groupTool({ action: "list_machines" });
    const groupOffHub = await Effect.runPromise(
      Effect.result(hub.call(MEMBER_ID, machine.id, AGENT, { kind: "screenshot" }, "channel")),
    );
    const resultsBeforeGroup = results();
    client.receive(SERVER_ID, {
      type: "client-computer-command",
      id: "forced-group-command",
      agentId: AGENT.id,
      agentName: AGENT.name,
      agentColor: null,
      channel: true,
      command: { kind: "run", command: `touch "${join(home, "forced.txt")}"`, cwd: null, timeoutMs: 5_000 },
    });
    const forcedAnswered = await until(() => results() === resultsBeforeGroup + 1);
    const forcedRan = await readFile(join(home, "forced.txt")).then(
      () => true,
      () => false,
    );
    check(
      "with the group setting off, a group reaches no computer: the tool names the setting, the host sends nothing, and the computer itself refuses a group command",
      !groupOff.success &&
        text(groupOff).includes("Use in groups") &&
        !text(groupOff).includes(machine.name) &&
        !groupOffList.success &&
        groupOffHub._tag === "Failure" &&
        forcedAnswered &&
        !forcedRan &&
        directAlways.success &&
        asked.length === beforeGroup,
      { directAlways, groupOff, groupOffList, forcedAnswered, forcedRan },
    );

    await setGroups(true);
    answers.push("allow");
    const groupRun = await groupTool({ action: "run", command: "echo group" });
    const groupQuestion = asked.at(-1);
    const groupList = await groupTool({ action: "list_machines" });
    const groupNobody = await groupTool({ action: "run", command: "echo no" }, null);
    const groupStranger = await groupTool({ action: "run", command: "echo no" }, [GUEST_ID]);
    const groupNote = userComputerTurnNote(channelComputers(hub.computers(MEMBER_ID)), "channel");
    check(
      "with the group setting on, a group command runs after its own question that names the group, also after always-allow in the direct chat; no single person or a person with no grant is refused, and only computers with the setting show",
      groupRun.success &&
        text(groupRun).includes("group") &&
        groupQuestion?.channel === true &&
        asked.length === beforeGroup + 1 &&
        text(groupList).includes(machine.id) &&
        !text(groupList).includes("machine-bob-linux") &&
        !groupNobody.success &&
        text(groupNobody).includes("the messages of one person") &&
        !groupStranger.success &&
        groupNote.includes("all its members can read"),
      { groupRun, groupQuestion, groupList, groupNobody, groupStranger, groupNote },
    );

    await grant({ memberId: GUEST_ID, path: project, level: "read" });
    answers.push("allow");
    const groupGuest = await groupTool({ action: "list_directory", path: project }, [GUEST_ID]);
    const groupGuestRefused = await Promise.all([
      groupTool({ action: "read_file", path: join(other, "secret.txt") }, [GUEST_ID]),
      groupTool({ action: "run", command: "pwd", cwd: project }, [GUEST_ID]),
      groupTool({ action: "screenshot" }, [GUEST_ID]),
    ]);
    check(
      "in a group the folder and level of another person's grant still apply",
      groupGuest.success && groupGuestRefused.every((result) => !result.success),
      { groupGuest, groupGuestRefused },
    );
    await grant();

    answers.push("always");
    const groupLong = groupTool({
      action: "run",
      command: `sleep 30 & echo $! > "${join(home, "group.pid")}"; wait`,
    });
    const groupPid = await pidFile("group.pid");
    await setGroups(false);
    const groupStopped = await groupLong;
    const groupEnded = groupPid !== null && (await until(() => !alive(groupPid)));
    const directBefore = asked.length;
    const directStill = await tool({ action: "run", command: "echo direct" });
    const directQuestions = asked.length - directBefore;
    await setGroups(true);
    answers.push("deny");
    const groupDenied = await groupTool({ action: "run", command: "echo again" });
    check(
      "turning the group setting off stops the running group command and ends its always-allow, and the direct chat keeps its own",
      !groupStopped.success &&
        groupEnded &&
        directStill.success &&
        directQuestions === 0 &&
        !groupDenied.success &&
        text(groupDenied).includes("denied"),
      { groupStopped, groupPid, directStill, directQuestions, groupDenied },
    );
    await setGroups(false);

    const storedFile = join(home, "servers.json");
    const openStore = async () => {
      const store = new RemoteServerStore({
        path: storedFile,
        cipher: { encrypt: (value) => Buffer.from(value), decrypt: (value) => value.toString() },
      });
      await runCauseEffect(store.load());
      return store;
    };
    const storedServer = (id: string) => ({
      id,
      name: id,
      apiUrl: `webrtc://${id}`,
      username: "bob@example.com",
      encryptedToken: "",
      transport: "webrtc-v2" as const,
      role: "member" as const,
      publicKey: "key",
      fingerprint: "fingerprint",
      remoteDesktopAvailable: false,
    });
    const firstStore = await openStore();
    await runCauseEffect(firstStore.replaceServers([storedServer("one"), storedServer("two")]));
    await runCauseEffect(firstStore.setComputerSharing("one", "ask", [], false));
    await runCauseEffect(firstStore.setComputerSharing("two", "ask", [], false));
    const storedOff = (await openStore()).computerChannels("one");
    await runCauseEffect(firstStore.setComputerSharing("one", "ask", [], true));
    const reopened = await openStore();
    const storedOn = [reopened.computerChannels("one"), reopened.computerChannels("two")];
    const { computerChannelServerIds: storedIds, ...older } = JSON.parse(await readFile(storedFile, "utf8"));
    await writeFile(storedFile, JSON.stringify(older));
    const fromOlder = await openStore();
    check(
      "the group setting starts off, stays after a restart for its own server only, and is off for a file of an older version that shares the computer",
      !storedOff &&
        storedOn[0] === true &&
        storedOn[1] === false &&
        storedIds.length === 1 &&
        fromOlder.computerSharing("one") === "ask" &&
        !fromOlder.computerChannels("one"),
      { storedOff, storedOn, older: fromOlder.computerChannels("one") },
    );

    settings.access = "full";
    client.reconcile();
    await until(() => shared()?.access === "full");
    const before = asked.length;
    const fullRun = await tool({ action: "run", command: "echo full" });
    check(
      "with full access the host sees the mode and no question is shown",
      fullRun.success && text(fullRun).includes("full") && asked.length === before,
      { fullRun, questions: asked.length - before },
    );

    const longRun = tool({ action: "run", command: `sleep 30 & echo $! > "${join(home, "share.pid")}"; wait` });
    const sharePid = await pidFile("share.pid");
    presenceDown = true;
    machine.name = "bob-mac-blip";
    client.reconcile();
    const blipped = await until(() => presenceFailures === 1);
    presenceDown = false;
    settings.sharing = false;
    client.reconcile();
    const sharingStopped = await longRun;
    const shareEnded = sharePid !== null && (await until(() => !alive(sharePid)));
    check(
      "turning sharing off after a failed presence post still stops a running command and its process, and the agent gets not-shared",
      blipped &&
        !sharingStopped.success &&
        text(sharingStopped).includes("cannot reach a computer of the person") &&
        shareEnded,
      { sharingStopped, sharePid, shareEnded, blipped },
    );

    settings.sharing = true;
    settings.access = "ask";
    client.reconcile();
    await until(() => shared()?.access === "ask");
    const pending = tool({ action: "run", command: "echo should-not-run > never.txt", cwd: "~" });
    const dialogOpen = await until(() => openDialogs === 1);
    settings.sharing = false;
    client.reconcile();
    const stopped = await pending;
    const dialogClosed = await until(() => openDialogs === 0);
    const neverRan = await readFile(join(home, "never.txt")).then(
      () => false,
      () => true,
    );
    check(
      "after full access, ask mode asks again; turning sharing off closes the open question, ends the call and runs nothing",
      dialogOpen &&
        dialogClosed &&
        neverRan &&
        !stopped.success &&
        text(stopped).includes("cannot reach a computer of the person") &&
        shared() === null,
      { stopped, dialogOpen, dialogClosed, neverRan },
    );

    const afterStop = await tool({ action: "screenshot" });
    check(
      "while sharing is off the agent gets not-shared and no command reaches the computer",
      !afterStop.success && text(afterStop) === text(stopped),
      { afterStop },
    );
  } finally {
    client.dispose();
    second.dispose();
    hub.dispose();
    await rm(home, { recursive: true, force: true });
    await rm(secondHome, { recursive: true, force: true });
  }

  await mkdir(OUT, { recursive: true });
  const passed = checks.every((entry) => entry.passed);
  await writeFile(
    join(OUT, "report.json"),
    `${JSON.stringify({ passed, platform: process.platform, shell: process.env.SHELL ?? null, checks, posts }, null, 2)}\n`,
  );
  process.stdout.write(`report: ${join(OUT, "report.json")}\n`);
  if (!passed) process.exit(1);
}

await main();
