import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { chromium } from "playwright-core";

const OUT = resolve(import.meta.dirname, "../../../.brewbot-build/composer-skill-list-e2e");
const STORYBOOK = process.env.BREWBOT_STORYBOOK_URL ?? "http://localhost:6230";
const GIVEN = ["Release Notes", "Transitions Polish", "Shadcn To Zaidan"];
const HIDDEN = ["Site Hosting", "meeting-notes"];

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ channel: "chrome" });
const lists: Record<string, string[]> = {};
try {
  const page = await browser.newPage({ viewport: { width: 900, height: 700 } });
  for (const trigger of ["$", "/"]) {
    await page.goto(
      `${STORYBOOK}/iframe.html?id=conversation-composereditor--skill-picker&viewMode=story&globals=locale:en`,
    );
    const editor = page.locator('.composer [contenteditable="true"]');
    await editor.waitFor({ timeout: 60_000 });
    await editor.click();
    await page.keyboard.type(trigger);
    await page.getByRole("option").first().waitFor();
    const options = await page.getByRole("option").allTextContents();
    lists[trigger] = options;
    await page.screenshot({ path: resolve(OUT, `list-${trigger === "$" ? "dollar" : "slash"}.png`) });
    for (const name of GIVEN) {
      assert.ok(
        options.some((option) => option.includes(name)),
        `${trigger} must list ${name}`,
      );
    }
    for (const name of HIDDEN) {
      assert.ok(!options.some((option) => option.includes(name)), `${trigger} must not list ${name}`);
    }
  }
} finally {
  await browser.close();
  writeFileSync(resolve(OUT, "report.json"), `${JSON.stringify(lists, null, 2)}\n`);
}
process.stdout.write(`composer-skill-list-e2e passed: ${JSON.stringify(lists)}\n`);
