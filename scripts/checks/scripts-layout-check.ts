import { readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const scriptsDirectory = join(dirname(fileURLToPath(import.meta.url)), "..");
const allowedTopLevelFiles = new Set(["README.md", "install-server.sh"]);

const looseFiles = readdirSync(scriptsDirectory, { withFileTypes: true })
  .filter((entry) => entry.isFile() && !entry.name.startsWith(".") && !allowedTopLevelFiles.has(entry.name))
  .map((entry) => entry.name)
  .sort();

if (looseFiles.length > 0) {
  process.stderr.write(
    `scripts/ has loose files at the top level. Move each into a folder; see scripts/README.md:\n${looseFiles
      .map((name) => `  scripts/${name}`)
      .join("\n")}\n`,
  );
  process.exit(1);
}

process.stdout.write("scripts/ layout: no loose files at the top level\n");
