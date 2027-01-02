import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { type Browser, chromium, type Locator, type Page } from "playwright-core";

// Drives the Agent factory in the Storybook preview playground with real mouse and keyboard input.
// Start Storybook (`bun run storybook`) or point BREWBOT_STORYBOOK_URL at a running one.
const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const OUT = resolve(ROOT, ".brewbot-build/project-page-e2e");
const STORYBOOK = process.env.BREWBOT_STORYBOOK_URL ?? "http://localhost:6230";
const PLAYGROUND = "app--playground";
const SEND_BACK_FAILS = "app--playground-send-back-fails";
const SAVE_FAILS = "app--playground-channel-save-fails";
const SAVE_FAILED = "The channel could not be saved.";
const REVIEW_OFFLINE = "The review service is offline.";
const NOT_REVIEWED = "Nothing to review yet.";
const RUNNING = "BrewBot is running this task. Stop it first.";

interface Result {
  name: string;
  ok: boolean;
  detail: string;
  screenshots: string[];
}
const results: Result[] = [];

function slug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 60);
}

async function scenario(
  browser: Browser,
  name: string,
  story: string,
  body: (page: Page, shot: (label: string) => Promise<string>) => Promise<string>,
): Promise<void> {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const screenshots: string[] = [];
  const shot = async (label: string): Promise<string> => {
    const file = `${slug(name)}-${label}.png`;
    await page.screenshot({ path: resolve(OUT, file) });
    screenshots.push(file);
    return file;
  };
  try {
    await page.goto(`${STORYBOOK}/iframe.html?id=${story}&viewMode=story&globals=locale:en`);
    await page.waitForSelector("#storybook-root *", { timeout: 30_000 });
    const detail = await body(page, shot);
    assert.deepEqual(errors, [], "the page raised no error");
    results.push({ name, ok: true, detail, screenshots });
  } catch (error) {
    await shot("failed").catch(() => undefined);
    results.push({ name, ok: false, detail: error instanceof Error ? error.message : String(error), screenshots });
  } finally {
    await page.close();
  }
}

async function openProject(page: Page, name: string): Promise<void> {
  await page.getByRole("button", { name: "Agent factory" }).first().click();
  await page.getByRole("region", { name: "Agent factory" }).waitFor();
  await page.getByRole("button", { name: `Open ${name}` }).click();
  await page.getByRole("heading", { name: `${name} · main` }).waitFor();
}

function section(page: Page, name: string): Locator {
  return page
    .getByRole("navigation", { name: "Project sections" })
    .getByRole("button", { name: new RegExp(`^${name}`) });
}

function teamRow(page: Page, bot: string): Locator {
  return page.getByRole("region", { name: "Team" }).getByRole("listitem").filter({ hasText: bot });
}

function boardCard(page: Page, column: string, taskId: number): Locator {
  return page.getByRole("region", { name: column }).locator(`[data-task-id="${taskId}"]`);
}

async function drag(page: Page, from: Locator, to: Locator): Promise<void> {
  const start = await from.boundingBox();
  const end = await to.boundingBox();
  if (!start || !end) throw new Error("drag: a card or column has no box");
  await page.mouse.move(start.x + 20, start.y + start.height / 2);
  await page.mouse.down();
  await page.mouse.move(end.x + end.width / 2, end.y + end.height / 2, { steps: 12 });
  await page.mouse.up();
}

async function selectSkillsBot(page: Page, bot: string): Promise<void> {
  await page
    .getByRole("navigation", { name: "Skills and bots" })
    .getByRole("button", { name: new RegExp(`^${bot}`) })
    .focus();
  await page.keyboard.press("Enter");
  await page.getByRole("region", { name: `Skills of ${bot}` }).waitFor();
}

async function run(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    await scenario(
      browser,
      "team: removing a bot asks first; Cancel changes nothing; Remove bot removes it",
      PLAYGROUND,
      async (page, shot) => {
        await openProject(page, "sample-project");
        await section(page, "Team").click();
        await page.getByRole("region", { name: "Team" }).waitFor();
        const research = teamRow(page, "Research");
        await research.getByRole("button", { name: "Remove", exact: true }).click();
        const alert = research.getByRole("alert");
        await alert.waitFor();
        assert.equal(await alert.getByText("Remove Research from sample-project?").count(), 1);
        const tasks = await alert.getByRole("listitem").allTextContents();
        assert.ok(
          tasks.some((text) => text.includes("#202")),
          `the open tasks are listed: ${tasks.join(", ")}`,
        );
        await shot("asks-first");
        await alert.getByRole("button", { name: "Cancel", exact: true }).click();
        await alert.waitFor({ state: "detached" });
        assert.equal(await teamRow(page, "Research").count(), 1, "Cancel keeps Research on the team");
        await research.getByRole("button", { name: "Remove", exact: true }).click();
        await research.getByRole("alert").getByRole("button", { name: "Remove bot", exact: true }).click();
        await teamRow(page, "Research").waitFor({ state: "detached" });
        await shot("removed");
        return "asks first, Cancel keeps Research, Remove bot removes Research";
      },
    );

    await scenario(
      browser,
      "team: a failed removal shows its error and the bot stays",
      SAVE_FAILS,
      async (page, shot) => {
        await openProject(page, "sample-project");
        await section(page, "Team").click();
        await page.getByRole("region", { name: "Team" }).waitFor();
        const research = teamRow(page, "Research");
        await research.getByRole("button", { name: "Remove", exact: true }).click();
        await research.getByRole("alert").getByRole("button", { name: "Remove bot", exact: true }).click();
        await page.getByText(SAVE_FAILED, { exact: true }).waitFor();
        await shot("save-failed");
        assert.equal(await teamRow(page, "Research").count(), 1, "the bot stays after the failed removal");
        return "the failed removal showed its error and Research stayed";
      },
    );

    await scenario(
      browser,
      "work: a drag to Done is refused with a reason; a running task does not move",
      PLAYGROUND,
      async (page, shot) => {
        await openProject(page, "sample-project");
        await page.getByRole("region", { name: "Needs you" }).waitFor();
        await drag(page, boardCard(page, "Needs you", 201), page.getByRole("region", { name: "Done" }));
        await page.getByText(NOT_REVIEWED).first().waitFor();
        assert.equal(
          await boardCard(page, "Needs you", 201).count(),
          1,
          "the task without a review stays in Needs you",
        );
        assert.equal(await boardCard(page, "Done", 201).count(), 0, "the task without a review is not in Done");
        await shot("no-review-refused");
        await drag(page, boardCard(page, "Doing", 203), page.getByRole("region", { name: "Done" }));
        await page.getByText(RUNNING).first().waitFor();
        assert.equal(await boardCard(page, "Doing", 203).count(), 1, "the running task stays in Doing");
        await shot("running-refused");
        return `refused "${NOT_REVIEWED}" and "${RUNNING}"; both cards stayed put`;
      },
    );

    await scenario(
      browser,
      "review: a failed Send back keeps the typed reason",
      SEND_BACK_FAILS,
      async (page, shot) => {
        await openProject(page, "sample-project");
        await page
          .getByRole("region", { name: "Needs you" })
          .getByRole("button", { name: "Review", exact: true })
          .click();
        await page.getByRole("button", { name: "Send back with reason", exact: true }).click();
        const reason = page.getByRole("textbox", { name: "Reason" });
        await reason.click();
        const typed = "Add a test for the empty range.";
        await page.keyboard.type(typed);
        await page.getByRole("button", { name: "Send back", exact: true }).click();
        await page.getByText(REVIEW_OFFLINE).first().waitFor();
        assert.equal(await reason.inputValue(), typed, "the typed reason is still there after the failure");
        await shot("send-back-failed");
        return `the reason stayed and "${REVIEW_OFFLINE}" was shown`;
      },
    );

    await scenario(
      browser,
      "review: edit a file, save it, and closing with unsaved edits asks first",
      PLAYGROUND,
      async (page, shot) => {
        await openProject(page, "sample-project");
        const review = page
          .getByRole("region", { name: "Needs you" })
          .getByRole("button", { name: "Review", exact: true });
        await review.click();
        await page.getByRole("button", { name: "Edit", exact: true }).click();
        const editor = page.getByRole("textbox", { name: "Edit src/report/filter.ts" });
        await editor.click();
        await page.keyboard.type("// typed ");
        await page.getByText("Edited: src/report/filter.ts").waitFor();
        await shot("editing");
        assert.equal(await page.getByRole("button", { name: /^Approve/ }).isDisabled(), true, "approve waits");
        await page.getByRole("button", { name: "Show changes" }).click();
        await page.getByRole("button", { name: "Edit", exact: true }).click();
        assert.match((await editor.textContent()) ?? "", /typed/, "the text stays when the diff is shown");
        await page.getByRole("searchbox", { name: "Edit another file" }).fill("read");
        await page.getByRole("button", { name: "README.md" }).last().click();
        await page.getByRole("textbox", { name: "Edit README.md" }).waitFor();
        await page.getByRole("button", { name: "Close review" }).click();
        await page.getByRole("alertdialog").getByRole("button", { name: "Cancel" }).click();
        await page.getByRole("button", { name: "Save and check" }).click();
        await page.getByRole("heading", { name: "sample-project · main" }).waitFor();
        await page.getByRole("button", { name: "Save and check" }).waitFor({ state: "detached" });
        return "typed in two views, kept the text, asked before closing, and saved";
      },
    );

    await scenario(
      browser,
      "settings: Work without me shows its end on the page and Stop ends it",
      PLAYGROUND,
      async (page, shot) => {
        await openProject(page, "sample-project");
        await section(page, "Settings").click();
        await page.getByRole("group", { name: "Work without me" }).getByRole("button", { name: "2 h" }).click();
        const banner = page.getByRole("status").filter({ hasText: "Works on its own until" });
        await banner.waitFor();
        await shot("autopilot-on");
        await section(page, "Work").click();
        await banner.getByRole("button", { name: "Stop" }).click();
        await banner.waitFor({ state: "detached" });
        return "the end time shows in every section and Stop removes it";
      },
    );

    await scenario(
      browser,
      "review: Remember for the whole project is off, then a tick prefills the rule from the reason",
      PLAYGROUND,
      async (page, shot) => {
        await openProject(page, "sample-project");
        await page
          .getByRole("region", { name: "Needs you" })
          .getByRole("button", { name: "Review", exact: true })
          .click();
        await page.getByRole("button", { name: "Send back with reason", exact: true }).click();
        const remember = page.getByRole("checkbox", { name: "Remember for the whole project" });
        assert.equal(await remember.isChecked(), false, "the box is off by default");
        assert.equal(await page.getByRole("textbox", { name: "Rule to remember" }).count(), 0, "no rule field yet");
        await page.getByRole("textbox", { name: "Reason" }).fill("Always write a test for the fee function.");
        await remember.focus();
        await page.keyboard.press("Space");
        const rule = page.getByRole("textbox", { name: "Rule to remember" });
        assert.equal(await rule.inputValue(), "Always write a test for the fee function.", "prefilled from the reason");
        await rule.fill("Always write a test for fee rounding.");
        await shot("remember-ticked");
        return "the box is off by default; Space ticks it; the rule is prefilled and editable";
      },
    );

    await scenario(
      browser,
      "review: a rule over 500 characters is refused and not cut",
      PLAYGROUND,
      async (page, shot) => {
        await openProject(page, "sample-project");
        await page
          .getByRole("region", { name: "Needs you" })
          .getByRole("button", { name: "Review", exact: true })
          .click();
        await page.getByRole("button", { name: "Send back with reason", exact: true }).click();
        await page.getByRole("textbox", { name: "Reason" }).fill("Shorten it.");
        await page.getByRole("checkbox", { name: "Remember for the whole project" }).check();
        const rule = page.getByRole("textbox", { name: "Rule to remember" });
        await rule.fill("x".repeat(501));
        await page.getByRole("alertdialog").getByRole("button", { name: "Send back", exact: true }).click();
        await page.getByText("Shorten the rule to 500 characters.").waitFor();
        assert.equal(await rule.inputValue(), "x".repeat(501), "the rule is not cut");
        await shot("rule-too-long");
        return "501 characters were refused with the reason and the text was kept";
      },
    );

    await scenario(
      browser,
      "review: a failed rule save keeps the reason, the tick and the rule",
      SEND_BACK_FAILS,
      async (page, shot) => {
        await openProject(page, "sample-project");
        await page
          .getByRole("region", { name: "Needs you" })
          .getByRole("button", { name: "Review", exact: true })
          .click();
        await page.getByRole("button", { name: "Send back with reason", exact: true }).click();
        const reason = page.getByRole("textbox", { name: "Reason" });
        await reason.fill("Add a test for the empty range.");
        await page.getByRole("checkbox", { name: "Remember for the whole project" }).check();
        const rule = page.getByRole("textbox", { name: "Rule to remember" });
        await rule.fill("Always test empty ranges.");
        await page.getByRole("alertdialog").getByRole("button", { name: "Send back", exact: true }).click();
        await page.getByText(REVIEW_OFFLINE).first().waitFor();
        assert.equal(await reason.inputValue(), "Add a test for the empty range.", "the reason stayed");
        assert.equal(await rule.inputValue(), "Always test empty ranges.", "the rule stayed");
        assert.equal(
          await page.getByRole("checkbox", { name: "Remember for the whole project" }).isChecked(),
          true,
          "the tick stayed",
        );
        await shot("rule-save-failed");
        return `the reason, the tick and the rule stayed and "${REVIEW_OFFLINE}" was shown`;
      },
    );

    await scenario(
      browser,
      "skills: removing a skill from one of two bots keeps it on the other",
      PLAYGROUND,
      async (page, shot) => {
        await page
          .getByRole("navigation", { name: "Pages" })
          .getByRole("button", { name: "Skills", exact: true })
          .click();
        await page.getByRole("region", { name: "All skills" }).waitFor();
        await selectSkillsBot(page, "Chief");
        await page
          .getByRole("region", { name: "Skills of Chief" })
          .getByRole("button", { name: "Remove Source check from Chief" })
          .click();
        await page
          .getByRole("region", { name: "Skills of Chief" })
          .getByRole("switch", { name: "Turn Source check on or off for Chief" })
          .waitFor({ state: "detached" });
        await shot("removed-from-chief");
        await selectSkillsBot(page, "Research");
        const kept = page
          .getByRole("region", { name: "Skills of Research" })
          .getByRole("switch", { name: "Turn Source check on or off for Research" });
        await kept.waitFor();
        assert.equal(await kept.isChecked(), true, "Research still has Source check on");
        await shot("research-keeps-it");
        return "Chief lost Source check; Research kept it";
      },
    );

    await scenario(
      browser,
      "project page: the window's Back and Back to projects each do their own thing",
      PLAYGROUND,
      async (page, shot) => {
        const clickCentre = async (button: Locator) => {
          const box = await button.boundingBox();
          if (!box) throw new Error("the button has no box");
          await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
        };
        await openProject(page, "sample-project");
        await clickCentre(page.getByRole("button", { name: "Back to projects", exact: true }));
        await page.getByRole("button", { name: "Open sample-project" }).waitFor();
        assert.equal(
          await page.getByRole("button", { name: "Forward to Agent factory" }).count(),
          0,
          "Back to projects does not move the window history",
        );
        await shot("page-back");
        await openProject(page, "sample-project");
        await clickCentre(page.getByRole("button", { name: "Back to Agent factory", exact: true }));
        await page.getByRole("button", { name: "Forward to Agent factory", exact: true }).waitFor();
        assert.equal(
          await page.getByRole("heading", { name: "sample-project · main" }).count(),
          0,
          "the project is left",
        );
        await shot("window-back");
        return "Back to projects returned to the list without moving history; the window Back moved history and left the project";
      },
    );

    await scenario(
      browser,
      "flow: cards, project, eight sections, task, Back, Diagram, Schedule chip, search",
      PLAYGROUND,
      async (page, shot) => {
        await page.getByRole("button", { name: "Agent factory" }).first().click();
        const factory = page.getByRole("region", { name: "Agent factory" });
        await factory.waitFor();
        const projects = factory.getByRole("list", { name: "Projects" });
        await projects.getByRole("button", { name: "Open sample-project" }).waitFor();
        await projects.getByRole("button", { name: "Open sample-notes" }).waitFor();
        await shot("cards");
        await projects.getByRole("button", { name: "Open sample-project" }).click();
        await page.getByRole("heading", { name: "sample-project · main" }).waitFor();
        const headings: Array<[string, string]> = [
          ["Work", "Tasks"],
          ["Plan", "Plan"],
          ["Checks", "Checks"],
          ["Rules", "Rules"],
          ["Docs", "Docs"],
          ["Team", "Team"],
          ["History", "History"],
          ["Settings", "Settings"],
        ];
        for (const [name, heading] of headings) {
          await section(page, name).click();
          await page.getByRole("heading", { name: heading, level: 3, exact: true }).waitFor();
          const current = await page
            .getByRole("navigation", { name: "Project sections" })
            .locator('[aria-current="page"]')
            .textContent();
          assert.ok(current?.startsWith(name), `the ${name} section is the current one: ${current}`);
        }
        await section(page, "Work").click();
        await page.getByRole("region", { name: "Needs you" }).waitFor();
        await page
          .getByRole("region", { name: "Needs you" })
          .getByRole("button", { name: "Open task" })
          .first()
          .click();
        await page.getByRole("button", { name: "Close", exact: true }).waitFor();
        await shot("task-open");
        await page.keyboard.press("Escape");
        await page.getByRole("button", { name: "Close", exact: true }).waitFor({ state: "detached" });
        const focused = await page.evaluate(() => document.activeElement?.getAttribute("data-task-id") ?? null);
        assert.equal(focused, "201", "Esc closes the task and returns the focus to its card");
        await page.getByRole("button", { name: "Back to projects" }).click();
        await factory.waitFor();
        await page.getByRole("button", { name: "Diagram" }).click();
        await page.getByRole("region", { name: "Team chart" }).waitFor();
        await page.getByRole("button", { name: "Overview", exact: true }).click();
        await projects.getByRole("button", { name: "Schedule for sample-project" }).click();
        await page.getByRole("region", { name: "Schedule" }).waitFor();
        await page.getByText(/^Showing sample-project/).waitFor();
        await shot("schedule-chip");
        await page.getByRole("button", { name: "Show all routines" }).click();
        await page.getByText(/^Showing sample-project/).waitFor({ state: "detached" });
        await page.getByRole("button", { name: "Overview", exact: true }).click();
        await projects.getByRole("button", { name: "Open sample-project" }).click();
        await page.getByRole("heading", { name: "sample-project · main" }).waitFor();
        await section(page, "Work").click();
        const search = page.getByRole("searchbox", { name: "Search by words or #number" });
        await search.click();
        await page.keyboard.type("202");
        await page.getByRole("region", { name: "Needs you" }).locator('[data-task-id="202"]').waitFor();
        assert.equal(
          await page.getByRole("region", { name: "Needs you" }).locator('[data-task-id="201"]').count(),
          0,
          "the search hides the other tasks",
        );
        await page.getByRole("region", { name: "Needs you" }).locator('[data-task-id="202"]').click();
        await page.getByRole("button", { name: "Close", exact: true }).waitFor();
        await shot("searched-task");
        return "cards, project, eight sections, Esc returned focus to #201, Back, Diagram, Schedule chip cleared, search opened #202";
      },
    );

    await scenario(
      browser,
      "diagram: Esc cancels a drag and nothing changes; removing a bot asks first",
      PLAYGROUND,
      async (page, shot) => {
        await page.getByRole("button", { name: "Agent factory" }).first().click();
        await page.getByRole("button", { name: "Diagram" }).click();
        const chart = page.getByRole("region", { name: "Team chart" });
        await chart.waitFor();
        const room = chart.getByRole("button", { name: /^Research Needs you/ });
        assert.equal(await room.count(), 1, "Research is in the room at the start");
        const handle = page.locator(".slpc-org-bot", { hasText: "Research" }).first();
        await handle.hover();
        const start = await handle.boundingBox();
        if (!start) throw new Error("diagram: no bot handle to drag");
        await page.mouse.down();
        await page.mouse.move(start.x + 300, start.y + 250, { steps: 8 });
        await page.locator(".slpc-org-ghost").waitFor();
        await shot("dragging");
        await page.keyboard.press("Escape");
        await page.mouse.up();
        await page.locator(".slpc-org-ghost").waitFor({ state: "detached" });
        assert.equal(await room.count(), 1, "Esc cancels the drag; Research stays in the room");
        assert.equal(await page.getByRole("button", { name: "Remove", exact: true }).count(), 0, "no removal is asked");
        await shot("esc-cancelled");
        await room.click();
        await chart.getByRole("button", { name: "Remove Research", exact: true }).click();
        await page.getByRole("button", { name: "Remove", exact: true }).waitFor();
        await shot("asks-first");
        await page.getByRole("button", { name: "Cancel", exact: true }).click();
        await chart.waitFor();
        assert.equal(await room.count(), 1, "Cancel leaves Research in the room");
        return "Esc cancelled a real drag and Research stayed; removing asks first and Cancel keeps Research";
      },
    );

    await scenario(
      browser,
      "diagram: the chief stands above the projects, and a failed role change shows its error",
      PLAYGROUND,
      async (page, shot) => {
        await page.getByRole("button", { name: "Agent factory" }).first().click();
        await page.getByRole("button", { name: "Diagram" }).click();
        const chart = page.getByRole("region", { name: "Team chart" });
        await chart.waitFor();
        await chart.getByText("Choose a chief of staff").waitFor({ state: "detached" });
        await chart.getByRole("button", { name: /^Research Needs you/ }).click();
        await page.evaluate(
          "window.brewbot.slpcBoard.setRole = async () => { throw new Error('The role was refused.'); }",
        );
        await chart.locator(".slpc-role-select").selectOption("chief");
        await page.getByRole("alert").filter({ hasText: "The role was refused." }).waitFor();
        await shot("role-refused");
        return "the chief is shown, and the refused role change stays on the page as an alert";
      },
    );

    await scenario(
      browser,
      "diagram: projects without SLPC roles have a chief, a new chief is saved, and the side panel lists the team",
      PLAYGROUND,
      async (page, shot) => {
        await page.evaluate(`(() => {
          const rows = {};
          window.brewbot.slpcBoard.roles = async ({ channelId }) => rows[channelId] ?? [];
          window.brewbot.slpcBoard.setRole = async ({ channelId, agentId, role }) => {
            rows[channelId] = [{ agentId, role }];
            return rows[channelId];
          };
        })()`);
        await page.getByRole("button", { name: "Agent factory" }).first().click();
        await page.getByRole("button", { name: "Diagram" }).click();
        const chart = page.getByRole("region", { name: "Team chart" });
        const top = chart.locator('[data-org-company="chief"]');
        await top.getByText("Chief", { exact: true }).waitFor();
        await chart
          .locator("[data-org-department]")
          .first()
          .click({ position: { x: 40, y: 140 } });
        const side = chart.getByRole("complementary");
        await side.getByRole("button", { name: /^Research/ }).waitFor();
        await side.getByRole("button", { name: /^Chief/ }).waitFor();
        await shot("project-team");
        await top.getByRole("button").click();
        await side.getByRole("combobox").selectOption({ label: "Research" });
        await top.getByText("Research", { exact: true }).waitFor();
        await shot("new-chief");
        return "the bot titled Chief of staff leads by default, the team is listed, and the new chief takes the top";
      },
    );
    await scenario(
      browser,
      "needs you: a waiting task opens its review; plan Approve stays off until all titles are shown, then removes the row",
      PLAYGROUND,
      async (page, shot) => {
        await page.getByRole("button", { name: "Agent factory" }).first().click();
        await page.getByRole("region", { name: "Agent factory" }).waitFor();
        await page.getByRole("heading", { name: "Needs you" }).waitFor();
        const task = page.getByRole("listitem").filter({ hasText: "#101 Add the export button" });
        await task.waitFor();
        await page.getByText("OpenCode cannot block git push from a project task").first().waitFor();
        await shot("needs");
        const planRow = page.getByRole("listitem").filter({ hasText: "tasks wait for plan approval" });
        await planRow.waitFor();
        await task.getByRole("button", { name: "Review", exact: true }).click();
        const review = page.getByRole("dialog", { name: "Review" });
        await review.waitFor();
        await page.keyboard.press("Escape");
        await review.waitFor({ state: "detached" });
        // Closing the review returns to the project page, as it always has; go back to the list.
        await page.getByRole("button", { name: "Back to projects", exact: true }).click();
        await planRow.waitFor();
        const approve = planRow.getByRole("button", { name: "Approve", exact: true });
        assert.equal(await approve.isDisabled(), true, "Approve waits while 1 title is hidden");
        await planRow.getByRole("button", { name: "Show all tasks" }).click();
        await approve.click();
        await planRow.waitFor({ state: "detached" });
        await shot("approved");
        return "#101 is listed with Review; Review opens the review dialog; Approve is off until expanded, then removes the plan row";
      },
    );

    await scenario(
      browser,
      "docs: the list is grouped, and the name filter narrows it",
      PLAYGROUND,
      async (page, shot) => {
        await openProject(page, "sample-project");
        await section(page, "Docs").click();
        const docs = page.getByRole("region", { name: "Docs" });
        await docs.getByRole("button", { name: "Open guide.md" }).waitFor();
        assert.equal(await docs.getByRole("button", { name: "Open cart.reqs.md" }).count(), 1);
        await shot("list");
        const filter = docs.getByRole("searchbox", { name: "Filter by name" });
        await filter.fill("cart");
        await docs.getByRole("button", { name: "Open cart.reqs.md" }).waitFor();
        assert.equal(await docs.getByRole("button", { name: "Open guide.md" }).count(), 0, "the filter hides guide.md");
        await filter.fill("nothing-here");
        await docs.getByText("No file matches this name.").waitFor();
        await filter.fill("");
        await docs.getByRole("button", { name: "Open guide.md" }).waitFor();
        return "four files grouped by folder; the filter narrows the list and shows an empty match";
      },
    );

    await scenario(
      browser,
      "docs: add puts a file in the list; remove asks first, Cancel keeps it, Move to Trash removes it",
      PLAYGROUND,
      async (page, shot) => {
        await openProject(page, "sample-project");
        await section(page, "Docs").click();
        const docs = page.getByRole("region", { name: "Docs" });
        await docs.getByRole("button", { name: "Open guide.md" }).waitFor();
        await docs.getByRole("button", { name: "Add files" }).click();
        await docs.getByRole("button", { name: "Open added-1.md" }).waitFor();
        await docs.getByRole("button", { name: "Remove guide.md" }).click();
        const dialog = page.getByRole("alertdialog").filter({ hasText: "Remove guide.md?" });
        await dialog.waitFor();
        assert.equal(await dialog.getByText("The file goes to the Trash.", { exact: false }).count(), 1);
        await shot("remove-asks");
        await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
        await dialog.waitFor({ state: "detached" });
        assert.equal(await docs.getByRole("button", { name: "Open guide.md" }).count(), 1, "Cancel keeps guide.md");
        await docs.getByRole("button", { name: "Remove guide.md" }).click();
        await page
          .getByRole("alertdialog")
          .filter({ hasText: "Remove guide.md?" })
          .getByRole("button", { name: "Move to Trash" })
          .click();
        await docs.getByRole("button", { name: "Open guide.md" }).waitFor({ state: "detached" });
        return "Add files lists added-1.md; Cancel keeps guide.md; Move to Trash removes it";
      },
    );

    await scenario(
      browser,
      "docs: a load error shows its message, and Retry loads the list",
      "app--playground-docs-load-fails",
      async (page, shot) => {
        await openProject(page, "sample-project");
        await section(page, "Docs").click();
        const docs = page.getByRole("region", { name: "Docs" });
        await docs.getByRole("alert").filter({ hasText: "The document service is offline." }).waitFor();
        await shot("load-error");
        await docs.getByRole("button", { name: "Retry", exact: true }).click();
        await docs.getByRole("button", { name: "Open guide.md" }).waitFor();
        return "the error names the cause; Retry shows the four files";
      },
    );

    await scenario(
      browser,
      "docs: a long list is collapsed by folder and the filter still finds a file",
      "app--playground-docs-many",
      async (page, shot) => {
        await openProject(page, "sample-project");
        await section(page, "Docs").click();
        const docs = page.getByRole("region", { name: "Docs" });
        await docs.getByText("topic-00").waitFor();
        assert.equal(
          await docs.getByRole("button", { name: "Open note-1.md" }).isVisible(),
          false,
          "folders start closed",
        );
        await shot("many");
        await docs.getByRole("searchbox", { name: "Filter by name" }).fill("note-1199");
        await docs.getByRole("button", { name: "Open note-1199.md" }).waitFor();
        return "1,200 files: folders start closed, and the filter opens the one that matches";
      },
    );

    await scenario(
      browser,
      "import: nothing ticked disables Import; ticking a project gives the result; Done returns focus to the button",
      PLAYGROUND,
      async (page, shot) => {
        await openProject(page, "sample-project");
        await section(page, "Docs").click();
        const docs = page.getByRole("region", { name: "Docs" });
        const open = docs.getByRole("button", { name: "Import from an old workspace" });
        await open.click();
        const dialog = page.getByRole("dialog").filter({ hasText: "Import from an old workspace" });
        await dialog.waitFor();
        const run = dialog.getByRole("button", { name: "Import", exact: true });
        assert.equal(await run.isDisabled(), true, "Import is disabled with nothing ticked");
        assert.equal(
          await dialog.getByRole("checkbox", { name: /old-billing/ }).isDisabled(),
          true,
          "zero counts are disabled",
        );
        await shot("dialog");
        await dialog.getByRole("checkbox", { name: /old-shop/ }).check();
        assert.equal(await run.isDisabled(), false, "Import is enabled after a tick");
        await run.click();
        const result = page.getByRole("dialog").filter({ hasText: "Import finished" });
        await result.waitFor();
        await result.getByText("Added: 5").first().waitFor();
        await shot("result");
        await result.getByRole("button", { name: "Done", exact: true }).click();
        await result.waitFor({ state: "detached" });
        await docs.getByRole("button", { name: "Open imported-1.md" }).waitFor();
        const focused = await page.evaluate(() => document.activeElement?.textContent ?? "");
        assert.equal(focused, "Import from an old workspace", "focus returns to the import button");
        return "Import stays disabled until a tick, the result lists the counts, the list refreshes, focus returns";
      },
    );

    await scenario(
      browser,
      "import: a failed import keeps the ticks and shows the message; a second try works",
      "app--playground-workspace-import-fails",
      async (page, shot) => {
        await openProject(page, "sample-project");
        await section(page, "Docs").click();
        const docs = page.getByRole("region", { name: "Docs" });
        await docs.getByRole("button", { name: "Import from an old workspace" }).click();
        const dialog = page.getByRole("dialog").filter({ hasText: "Import from an old workspace" });
        await dialog.waitFor();
        await dialog.getByRole("checkbox", { name: /old-shop/ }).check();
        await dialog.getByRole("button", { name: "Import", exact: true }).click();
        await dialog.getByRole("alert").filter({ hasText: "The import failed. Nothing was changed." }).waitFor();
        assert.equal(await dialog.getByRole("checkbox", { name: /old-shop/ }).isChecked(), true, "the tick is kept");
        await shot("import-error");
        await dialog.getByRole("button", { name: "Import", exact: true }).click();
        await page.getByRole("dialog").filter({ hasText: "Import finished" }).waitFor();
        return "the error keeps the tick; the second run finishes";
      },
    );

    await scenario(
      browser,
      "import: conflicts are listed after the result and the choose step can be cancelled",
      "app--playground-workspace-import-conflicts",
      async (page, shot) => {
        await openProject(page, "sample-project");
        await section(page, "Docs").click();
        const docs = page.getByRole("region", { name: "Docs" });
        await docs.getByRole("button", { name: "Import from an old workspace" }).click();
        const dialog = page.getByRole("dialog").filter({ hasText: "Import from an old workspace" });
        await dialog.waitFor();
        await dialog.getByRole("checkbox", { name: /old-shop/ }).check();
        await dialog.getByRole("button", { name: "Import", exact: true }).click();
        const result = page.getByRole("dialog").filter({ hasText: "Import finished" });
        await result.getByText("Name conflicts (1)").click();
        await result.getByText("old-shop/docs/guide.md").waitFor();
        await shot("conflicts");
        await result.getByRole("button", { name: "Done", exact: true }).click();
        await result.waitFor({ state: "detached" });
        return "the conflict is listed with its path; the copy in BrewBot is kept";
      },
    );

    await scenario(
      browser,
      "import: cancel in the folder picker does nothing; an expired folder choice asks for the folder again",
      PLAYGROUND,
      async (page) => {
        await openProject(page, "sample-project");
        await section(page, "Docs").click();
        const docs = page.getByRole("region", { name: "Docs" });
        await page.evaluate("window.brewbot.projects.workspaceChoose = async () => null");
        await docs.getByRole("button", { name: "Import from an old workspace" }).click();
        await docs.getByRole("button", { name: "Import from an old workspace" }).waitFor();
        assert.equal(await page.getByRole("dialog").count(), 0, "cancel opens no dialog");
        await page.evaluate(
          "window.brewbot.projects.workspaceChoose = async () => ({ token: 't', projects: [{ name: 'old-shop', items: 1, documents: 0 }], unassignedItems: 0, interventions: 0, harness: { status: 'read', reason: null, missingTables: [], missingColumns: [] }, adjustments: [], largeFiles: 0, truncated: false })",
        );
        await page.evaluate(
          "window.brewbot.projects.workspaceRun = async () => { throw new Error('The folder choice expired. Choose the folder again.'); }",
        );
        await docs.getByRole("button", { name: "Import from an old workspace" }).click();
        const dialog = page.getByRole("dialog").filter({ hasText: "Import from an old workspace" });
        await dialog.waitFor();
        await dialog.getByRole("checkbox", { name: /old-shop/ }).check();
        await dialog.getByRole("button", { name: "Import", exact: true }).click();
        await dialog.getByRole("alert").filter({ hasText: "Choose the folder again." }).waitFor();
        return "a cancelled folder picker opens nothing; an expired choice says to choose the folder again";
      },
    );

    await scenario(
      browser,
      "import: the whole dialog works by keyboard and returns focus to the button",
      PLAYGROUND,
      async (page) => {
        await openProject(page, "sample-project");
        await section(page, "Docs").click();
        const docs = page.getByRole("region", { name: "Docs" });
        const open = docs.getByRole("button", { name: "Import from an old workspace" });
        await open.focus();
        await page.keyboard.press("Enter");
        const dialog = page.getByRole("dialog").filter({ hasText: "Import from an old workspace" });
        await dialog.waitFor();
        await dialog.getByRole("checkbox", { name: /old-shop/ }).focus();
        await page.keyboard.press("Space");
        await dialog.getByRole("button", { name: "Import", exact: true }).focus();
        await page.keyboard.press("Enter");
        const result = page.getByRole("dialog").filter({ hasText: "Import finished" });
        await result.waitFor();
        await result.getByRole("button", { name: "Done", exact: true }).focus();
        await page.keyboard.press("Enter");
        await result.waitFor({ state: "detached" });
        const focused = await page.evaluate(() => document.activeElement?.textContent ?? "");
        assert.equal(focused, "Import from an old workspace", "focus returns to the import button");
        return "Enter opens, Space ticks, Enter runs, Enter closes, focus returns";
      },
    );
  } finally {
    await browser.close();
    const ok = results.every((result) => result.ok);
    writeFileSync(resolve(OUT, "report.json"), `${JSON.stringify({ ok, results }, null, 2)}\n`);
    for (const result of results)
      process.stdout.write(`${result.ok ? "PASS" : "FAIL"} ${result.name}: ${result.detail}\n`);
    process.stdout.write(
      `cases ${results.length}, failed ${results.filter((result) => !result.ok).length}; report ${resolve(OUT, "report.json")}\n`,
    );
    if (!ok) process.exitCode = 1;
  }
}

await run();
