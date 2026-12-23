import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { messages } from "../../../../i18n/src/messages/en/slpcBoard";

// Vitest runs from the repository root; the jsdom environment has no file: import.meta.url.
const FEATURE_DIR = join(process.cwd(), "packages/ui/src/features/slpc-board");
const RENDERER_DIR = join(process.cwd(), "src/renderer/src/features/slpc-board");

function sourceFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

describe("R-SB-14 slpc-board i18n keys", () => {
  it("R-SB-14 defines every slpcBoard key used by the board source in the English catalog", () => {
    const keyPattern = /["'`](slpcBoard\.[A-Za-z0-9_.]+)["'`]/g;
    const used = new Set<string>();
    const files = [...sourceFiles(FEATURE_DIR), ...sourceFiles(RENDERER_DIR)];
    for (const file of files) {
      for (const match of readFileSync(file, "utf8").matchAll(keyPattern)) used.add(match[1] ?? "");
    }
    const defined = new Set<string>(Object.keys(messages));
    expect(used.size).toBeGreaterThan(0);
    const missing = [...used].filter((key) => !defined.has(key));
    expect(missing).toEqual([]);
  });
});
