import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readdir, readFile, realpath, rm, stat, symlink, truncate, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { isDeepStrictEqual } from "node:util";
import { WORKSPACE_IMPORT_FILE_LIMIT } from "@brewbot/contracts/ipc";
import { Effect } from "effect";
import { migrateBrewBotDatabase } from "../../../src/backend/brewbot-database-schema";
import { SlpcStore } from "../../../src/backend/slpc-board/slpc-store";
import { HARNESS_DATABASE_BYTES_LIMIT } from "../../../src/backend/workspace-import/harness-database";
import { createWorkspaceImport } from "../../../src/backend/workspace-import/project-import";
import {
  readWorkspaceInventory,
  WorkspaceImportRefused,
  type WorkspaceInventory,
} from "../../../src/backend/workspace-import/workspace-import";

const WORK_ITEM_SCHEMA = `CREATE TABLE work_item (
  id INTEGER PRIMARY KEY, type TEXT, title TEXT, description TEXT, acceptance_criteria TEXT, state TEXT,
  priority TEXT, severity TEXT, parent_id INTEGER, spec_path TEXT, tags TEXT, created_at TEXT, updated_at TEXT,
  assigned_to TEXT, story_points REAL, runner TEXT)`;

const INTERVENTION_SCHEMA = `CREATE TABLE intervention (
  id INTEGER PRIMARY KEY, created_at TEXT, trace_id TEXT, story_id TEXT, type TEXT, description TEXT,
  source TEXT, impact TEXT, work_item_id INTEGER)`;

const ITEM_ROWS = [
  {
    id: 1,
    type: "Task",
    title: "Shop cart totals",
    description: "Fix rounding.",
    acceptance_criteria: "Totals match.",
    state: "Active",
    priority: "P1",
    severity: null,
    parent_id: null,
    spec_path: "InvertedPyramid/1.Codebase/projects/shop-web/plans/cart.reqs.md",
    tags: "[]",
    created_at: "2026-01-02 03:04:05",
    updated_at: "2026-01-03 03:04:05",
  },
  {
    id: 2,
    type: "Task",
    title: "Invoice export",
    description: "Export CSV.",
    acceptance_criteria: "",
    state: "New",
    priority: "P2",
    severity: null,
    parent_id: 1,
    spec_path: null,
    tags: "billing-api",
    created_at: "2026-01-02 03:04:05",
    updated_at: "2026-01-02 03:04:05",
  },
];

const insertItem = (db: DatabaseSync, row: Record<string, string | number | null>) => {
  const columns = Object.keys(row);
  db.prepare(`INSERT INTO work_item (${columns.join(", ")}) VALUES (${columns.map(() => "?").join(", ")})`).run(
    ...Object.values(row),
  );
};

let base = "";
let root = "";

const write = (path: string, text: string) =>
  mkdir(join(path, ".."), { recursive: true }).then(() => writeFile(path, text));

const writeDatabase = (
  items: readonly Record<string, string | number | null>[],
  extra: (db: DatabaseSync) => void = () => {},
) => {
  const db = new DatabaseSync(join(root, "harness", "harness.db"));
  db.exec(WORK_ITEM_SCHEMA);
  db.exec(INTERVENTION_SCHEMA);
  for (const row of items) insertItem(db, row);
  extra(db);
  db.close();
};

const makeWorkspace = async () => {
  await write(join(root, "InvertedPyramid/1.Codebase/projects/shop-web/map/README.md"), "# Shop map\n");
  await write(join(root, "InvertedPyramid/1.Codebase/projects/shop-web/docs/guide.md"), "guide");
  await write(join(root, "InvertedPyramid/1.Codebase/projects/shop-web/plans/cart.reqs.md"), "plan");
  await write(join(root, "InvertedPyramid/1.Codebase/projects/shop-web/.env"), "SECRET=1");
  await write(join(root, "InvertedPyramid/1.Codebase/projects/shop-web/docs/.env.local"), "SECRET=2");
  await write(join(root, "InvertedPyramid/1.Codebase/projects/shop-web/docs/id_rsa"), "key");
  await write(join(root, "InvertedPyramid/1.Codebase/projects/shop-web/docs/tls.pem"), "key");
  await write(join(root, "InvertedPyramid/1.Codebase/projects/shop-web/docs/node_modules/pkg/index.md"), "x");
  await write(join(root, "InvertedPyramid/1.Codebase/projects/shop-web/src/app.ts"), "code");
  await write(join(root, "InvertedPyramid/1.Codebase/projects/billing-api/docs/api.md"), "api");
  await writeFile(
    join(root, "InvertedPyramid/1.Codebase/projects/billing-api/docs/big.md"),
    Buffer.alloc(1024 * 1024 + 1),
  );
  await write(join(root, "InvertedPyramid/3.Prose/skills/lead/learn-audit/SKILL.md"), "skill");
  await write(join(root, "InvertedPyramid/3.Prose/skills/vendor/tool/SKILL.md"), "skill");
  await write(join(root, "InvertedPyramid/3.Prose/skills/archive/old/SKILL.md"), "skill");
};

const hashTree = async (dir: string, prefix = ""): Promise<string[]> => {
  const entries = await readdir(dir, { withFileTypes: true });
  const lines: string[] = [];
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const path = join(dir, entry.name);
    const relative = `${prefix}${entry.name}`;
    if (entry.isDirectory()) lines.push(`dir ${relative}`, ...(await hashTree(path, `${relative}/`)));
    else if (entry.isSymbolicLink()) lines.push(`link ${relative}`);
    else
      lines.push(
        `file ${relative} ${createHash("sha256")
          .update(await readFile(path))
          .digest("hex")}`,
      );
  }
  return lines;
};

const read = (folder = root) => Effect.runPromise(readWorkspaceInventory(folder));

const allFilePaths = (inventory: WorkspaceInventory) =>
  inventory.projects.flatMap((project) => [...project.map, ...project.docs, ...project.plans].map((file) => file.path));

const itemsBy = (inventory: WorkspaceInventory, sourceId: number) =>
  inventory.harness.items.find((item) => item.sourceId === sourceId);

const setUp = async () => {
  base = await mkdtemp(join(tmpdir(), "brewbot-ws-import-test-"));
  root = join(base, "workspace");
  await mkdir(join(root, "harness"), { recursive: true });
};

const tearDown = () => rm(base, { recursive: true, force: true });

const cases: [name: string, run: () => Promise<void>][] = [];
const it = (name: string, run: () => Promise<void>) => cases.push([name, run]);

it("lists projects, document files, skills and harness data, and skips secrets", async () => {
  await makeWorkspace();
  writeDatabase(ITEM_ROWS);
  const inventory = await read();

  assert.deepEqual(
    inventory.projects.map((project) => project.name),
    ["billing-api", "shop-web"],
  );
  const shop = inventory.projects.find((project) => project.name === "shop-web");
  assert.equal(shop?.codeFolder, null);
  assert.deepEqual(
    shop?.map.map((file) => file.path),
    ["InvertedPyramid/1.Codebase/projects/shop-web/map/README.md"],
  );
  assert.deepEqual(
    shop?.docs.map((file) => file.path),
    ["InvertedPyramid/1.Codebase/projects/shop-web/docs/guide.md"],
  );
  assert.equal(shop?.plans?.length, 1);

  const paths = allFilePaths(inventory);
  assert.equal(
    paths.some((path) => /\.env|id_rsa|\.pem|node_modules|src\/app\.ts/.test(path)),
    false,
  );

  const big = inventory.projects
    .find((project) => project.name === "billing-api")
    ?.docs.find((file) => file.path.endsWith("big.md"));
  assert.deepEqual(big, {
    path: "InvertedPyramid/1.Codebase/projects/billing-api/docs/big.md",
    size: 1024 * 1024 + 1,
    tooLarge: true,
  });

  assert.deepEqual(
    inventory.skills.map((skill) => [skill.role, skill.name, skill.selectedByDefault]),
    [
      ["archive", "old", false],
      ["lead", "learn-audit", true],
      ["vendor", "tool", false],
    ],
  );
  assert.equal(inventory.skills[1]?.path, "InvertedPyramid/3.Prose/skills/lead/learn-audit/SKILL.md");
  assert.equal(inventory.truncated, false);
  assert.equal(inventory.harness.status, "read");
  assert.equal(inventory.harness.items.length, 2);
});

it("refuses a folder that is not a workspace, and a path that is not absolute", async () => {
  assert.equal((await Effect.runPromise(Effect.flip(readWorkspaceInventory(base)))).reason, "not-a-workspace");
  assert.ok(
    (await Effect.runPromise(Effect.flip(readWorkspaceInventory("relative/path")))) instanceof WorkspaceImportRefused,
  );
});

it("joins the code folders with the document folders, and follows a code folder kept elsewhere", async () => {
  await makeWorkspace();
  const elsewhere = join(base, "billing-code");
  await mkdir(elsewhere);
  await mkdir(join(root, "projects", "mobile-app"), { recursive: true });
  await symlink(elsewhere, join(root, "projects", "billing-api"));
  writeDatabase([{ ...ITEM_ROWS[0], id: 1, spec_path: "projects/mobile-app/a.md" }]);
  const inventory = await read();
  assert.deepEqual(
    inventory.projects.map((project) => [project.name, project.codeFolder]),
    [
      ["billing-api", await realpath(elsewhere)],
      ["mobile-app", await realpath(join(root, "projects", "mobile-app"))],
      ["shop-web", null],
    ],
  );
  assert.equal(itemsBy(inventory, 1)?.projectName, "mobile-app");
});

it("skips a secret that a symlink gives another name", async () => {
  await makeWorkspace();
  const project = join(root, "InvertedPyramid/1.Codebase/projects/shop-web");
  await symlink(join(project, ".env"), join(project, "docs", "settings.md"));
  assert.equal(
    allFilePaths(await read()).some((path) => path.endsWith("settings.md")),
    false,
  );
});

it("accepts a folder that has only harness.db", async () => {
  writeDatabase(ITEM_ROWS);
  const inventory = await read();
  assert.deepEqual(inventory.projects, []);
  assert.equal(inventory.harness.items.length, 2);
});

it("reads the other parts when harness.db is missing", async () => {
  await makeWorkspace();
  await rm(join(root, "harness"), { recursive: true });
  const inventory = await read();
  assert.partialDeepStrictEqual(inventory.harness, { status: "missing", items: [], interventions: [] });
  assert.equal(inventory.projects.length, 2);
});

it("reports a broken harness.db and still reads the rest, leaving no temporary copy", async () => {
  await makeWorkspace();
  await writeFile(join(root, "harness", "harness.db"), "this is not a sqlite database".repeat(100));
  const tmp = join(base, "tmp");
  await mkdir(tmp);
  const previous = process.env.TMPDIR;
  process.env.TMPDIR = tmp;
  try {
    const inventory = await read();
    assert.equal(inventory.harness.status, "broken");
    assert.equal(typeof inventory.harness.reason, "string");
    assert.equal(inventory.projects.length, 2);
    assert.deepEqual(await readdir(tmp), []);
  } finally {
    process.env.TMPDIR = previous;
  }
});

it("removes the temporary copy after a successful read", async () => {
  writeDatabase(ITEM_ROWS);
  const tmp = join(base, "tmp");
  await mkdir(tmp);
  const previous = process.env.TMPDIR;
  process.env.TMPDIR = tmp;
  try {
    const inventory = await read();
    assert.equal(inventory.harness.status, "read");
    assert.deepEqual(await readdir(tmp), []);
  } finally {
    process.env.TMPDIR = previous;
  }
});

it("refuses a harness.db over 200 MB with a reason", async () => {
  await writeFile(join(root, "harness", "harness.db"), "");
  await truncate(join(root, "harness", "harness.db"), HARNESS_DATABASE_BYTES_LIMIT + 1);
  const inventory = await read();
  assert.equal(inventory.harness.status, "refused");
  assert.equal(inventory.harness.reason, "too-large");
});

it("reads a column-less old database and reports the missing column and table", async () => {
  const db = new DatabaseSync(join(root, "harness", "harness.db"));
  db.exec(`CREATE TABLE work_item (id INTEGER PRIMARY KEY, type TEXT, title TEXT, state TEXT, priority TEXT,
      created_at TEXT, updated_at TEXT)`);
  db.prepare(
    "INSERT INTO work_item (id, type, title, state, priority, created_at, updated_at) VALUES (1, 'Task', 'Old row', 'New', 'P2', '2026-01-02 03:04:05', '2026-01-02 03:04:05')",
  ).run();
  db.close();
  const inventory = await read();
  assert.equal(inventory.harness.status, "read");
  assert.deepEqual(inventory.harness.missingTables, ["intervention"]);
  assert.deepEqual(inventory.harness.missingColumns, [
    {
      table: "work_item",
      columns: ["description", "acceptance_criteria", "severity", "parent_id", "spec_path", "tags"],
    },
  ]);
  assert.partialDeepStrictEqual(inventory.harness.items[0], { sourceId: 1, title: "Old row", projectName: null });
});

it("reads data that is only in the -wal file", async () => {
  const db = new DatabaseSync(join(root, "harness", "harness.db"));
  db.exec("PRAGMA journal_mode = WAL; PRAGMA wal_autocheckpoint = 0");
  db.exec(WORK_ITEM_SCHEMA);
  db.exec(INTERVENTION_SCHEMA);
  for (const row of ITEM_ROWS) insertItem(db, row);
  try {
    assert.ok(await stat(join(root, "harness", "harness.db-wal")));
    const inventory = await read();
    assert.equal(inventory.harness.status, "read");
    assert.deepEqual(
      inventory.harness.items.map((item) => item.title),
      ["Shop cart totals", "Invoice export"],
    );
  } finally {
    db.close();
  }
});

it("does not follow a symlink that points outside, and stops on a loop", async () => {
  await makeWorkspace();
  const outside = join(base, "outside");
  await write(join(outside, "secret.md"), "outside text");
  const docs = join(root, "InvertedPyramid/1.Codebase/projects/shop-web/docs");
  await symlink(outside, join(docs, "linked-out"));
  await symlink(docs, join(docs, "loop"));
  const inventory = await read();
  assert.equal(
    allFilePaths(inventory).some((path) => path.includes("secret.md")),
    false,
  );
  assert.equal(allFilePaths(inventory).filter((path) => path.endsWith("guide.md")).length, 1);
});

it("flags truncation after 5,000 files", async () => {
  const docs = join(root, "InvertedPyramid/1.Codebase/projects/shop-web/docs");
  await mkdir(docs, { recursive: true });
  await Promise.all(
    Array.from({ length: WORKSPACE_IMPORT_FILE_LIMIT + 1 }, (_, index) => writeFile(join(docs, `f${index}.md`), "")),
  );
  const inventory = await read();
  assert.equal(inventory.truncated, true);
  assert.equal(inventory.projects[0]?.docs?.length, WORKSPACE_IMPORT_FILE_LIMIT);
});

it("leaves the source folder unchanged", async () => {
  await makeWorkspace();
  writeDatabase(ITEM_ROWS);
  const before = await hashTree(root);
  await read();
  assert.deepEqual(await hashTree(root), before);
});

it("keeps original values and lists what does not fit BrewBot", async () => {
  writeDatabase([
    { ...ITEM_ROWS[0], id: 10, title: "x".repeat(201) },
    { ...ITEM_ROWS[0], id: 11, title: "", severity: "High" },
    { ...ITEM_ROWS[0], id: 12, type: "Bug", severity: "Urgent", state: "Done" },
    { ...ITEM_ROWS[0], id: 13, description: "d".repeat(4001), spec_path: "p".repeat(1001), created_at: "soon" },
  ]);
  const inventory = await read();
  assert.equal(itemsBy(inventory, 10)?.title?.length, 201);
  for (const wanted of [
    { kind: "item", sourceId: 10, field: "title", reason: "text-too-long" },
    { kind: "item", sourceId: 11, field: "title", reason: "empty" },
    { kind: "item", sourceId: 11, field: "severity", reason: "severity-not-bug" },
    { kind: "item", sourceId: 12, field: "severity", reason: "severity-invalid" },
    { kind: "item", sourceId: 12, field: "state", reason: "state-unknown" },
    { kind: "item", sourceId: 13, field: "description", reason: "text-too-long" },
    { kind: "item", sourceId: 13, field: "spec_path", reason: "path-too-long" },
    { kind: "item", sourceId: 13, field: "created_at", reason: "time-missing" },
  ])
    assert.ok(
      inventory.harness.needsAdjusting.some((entry) => isDeepStrictEqual(entry, wanted)),
      JSON.stringify(wanted),
    );
  assert.equal(
    inventory.harness.needsAdjusting.some((entry) => entry.sourceId === 1),
    false,
  );
});

it("converts UTC times to ISO 8601", async () => {
  writeDatabase(ITEM_ROWS);
  const inventory = await read();
  assert.partialDeepStrictEqual(itemsBy(inventory, 1), {
    createdAt: "2026-01-02T03:04:05.000Z",
    updatedAt: "2026-01-03T03:04:05.000Z",
  });
});

it("reads interventions and flags the ones that do not fit", async () => {
  writeDatabase(ITEM_ROWS, (db) => {
    db.prepare(
      "INSERT INTO intervention (id, created_at, type, description, source, impact, work_item_id) VALUES (1, '2026-01-04 10:00:00', 'correction', 'Fix it', 'human', '', 1)",
    ).run();
    db.prepare(
      "INSERT INTO intervention (id, created_at, type, description, source, impact, work_item_id) VALUES (2, '2026-01-04 10:00:00', 'nudge', 'Fix it', 'human', '', 1)",
    ).run();
  });
  const inventory = await read();
  assert.equal(inventory.harness.interventions.length, 2);
  assert.deepEqual(inventory.harness.needsAdjusting, [
    { kind: "intervention", sourceId: 2, field: "type", reason: "not-a-type" },
  ]);
});

it("assigns by spec_path, then description, then tag, and matches whole names only", async () => {
  await makeWorkspace();
  await mkdir(join(root, "InvertedPyramid/1.Codebase/projects/shop"), { recursive: true });
  writeDatabase([
    { ...ITEM_ROWS[0], id: 20, spec_path: "InvertedPyramid/1.Codebase/projects/shop-web/plans/a.md" },
    { ...ITEM_ROWS[0], id: 21, spec_path: "InvertedPyramid/1.Codebase/projects/shop/plans/b.md" },
    { ...ITEM_ROWS[0], id: 22, spec_path: null, description: "See projects/billing-api/docs/x.md", tags: "[]" },
    {
      ...ITEM_ROWS[0],
      id: 23,
      spec_path: null,
      description: "projects/shop-web/ and projects/billing-api/",
      tags: "[]",
    },
    { ...ITEM_ROWS[0], id: 24, spec_path: null, description: "no path", tags: '["billing-api"]' },
    { ...ITEM_ROWS[0], id: 25, spec_path: null, description: "no path", tags: "shop" },
    { ...ITEM_ROWS[0], id: 26, spec_path: "projects/shop-web/x.md", tags: '["billing-api"]' },
  ]);
  const inventory = await read();
  const project = (id: number) => itemsBy(inventory, id)?.projectName;
  assert.equal(project(20), "shop-web");
  assert.equal(project(21), "shop");
  assert.equal(project(22), "billing-api");
  assert.equal(project(23), null);
  assert.equal(project(24), "billing-api");
  assert.equal(project(25), "shop");
  assert.equal(project(26), "shop-web");
});

it("leaves an item with no match unassigned", async () => {
  writeDatabase([{ ...ITEM_ROWS[0], id: 30, spec_path: null, description: "none", tags: "[]" }]);
  const inventory = await read();
  assert.equal(itemsBy(inventory, 30)?.projectName, null);
});

// ---- import into a BrewBot project ---------------------------------------------------------

const NOW = "2027-01-02T00:00:00.000Z";
const CHANNEL = "chan-shop";

const listTree = async (dir: string): Promise<string[] | null> => {
  try {
    return await hashTree(dir);
  } catch {
    return null;
  }
};

const brewbot = () => {
  const db = new DatabaseSync(join(base, "brewbot.sqlite"));
  migrateBrewBotDatabase(db);
  db.prepare("INSERT INTO projection_channels(channel_id, channel_json) VALUES (?, '{}')").run(CHANNEL);
  db.prepare(
    "INSERT INTO projects (channel_id, root_path, main_branch, mode, created_at, updated_at) VALUES (?, ?, 'main', 'slpc', ?, ?)",
  ).run(CHANNEL, join(base, "code", "shop"), NOW, NOW);
  const store = new SlpcStore(db, () => NOW);
  const documentsBase = join(base, "project-documents");
  const importer = createWorkspaceImport({
    db,
    store,
    documentsBase,
    hasProject: (id) => id === CHANNEL,
    changed: () => undefined,
  });
  return { db, store, importer, documentsBase };
};

const runImport = async (
  importer: ReturnType<typeof brewbot>["importer"],
  names: string[],
  includeUnassigned = false,
) => {
  const preview = await importer.choose(root);
  return importer.run({ token: preview.token, channelId: CHANNEL, projectNames: names, includeUnassigned });
};

const count = (db: DatabaseSync, sql: string) => Number(db.prepare(sql).get()?.n ?? 0);

const SHOP_ROWS = [
  {
    ...ITEM_ROWS[0],
    id: 1,
    state: "Active",
    created_at: "2026-01-02 03:04:05",
    updated_at: "2026-01-03 03:04:05",
    spec_path: "InvertedPyramid/1.Codebase/projects/shop-web/plans/cart.reqs.md",
  },
  {
    ...ITEM_ROWS[1],
    id: 2,
    parent_id: 1,
    state: "New",
    tags: "shop-web",
    created_at: "2026-01-02 03:04:05",
    updated_at: "2026-01-02 03:04:05",
  },
];

it("first import adds items with parent links, original times, and no approval", async () => {
  await makeWorkspace();
  writeDatabase(SHOP_ROWS);
  const { db, store, importer } = brewbot();
  const report = await runImport(importer, ["shop-web"]);
  assert.deepEqual(report.items, { added: 2, existing: 0 });
  const [parent, child] = store.groupItems(CHANNEL);
  assert.ok(parent && child);
  assert.equal(parent.state, "New");
  assert.equal(parent.approvedAt, null);
  assert.equal(parent.createdAt, "2026-01-02T03:04:05.000Z");
  assert.equal(child.parentId, parent.id);
  assert.equal(child.createdAt, "2026-01-02T03:04:05.000Z");
  assert.ok(store.getItem(parent.id)?.activity.some((entry) => entry.detail.includes("was Active")));
  db.close();
});

it("second import adds nothing, also after the person edited an item", async () => {
  await makeWorkspace();
  writeDatabase(SHOP_ROWS);
  const { db, store, importer } = brewbot();
  await runImport(importer, ["shop-web"]);
  const [parent] = store.groupItems(CHANNEL);
  assert.ok(parent);
  store.update(parent.id, { title: "Edited in BrewBot" }, "person");
  const again = await runImport(importer, ["shop-web"]);
  assert.deepEqual(again.items, { added: 0, existing: 2 });
  assert.equal(count(db, "SELECT COUNT(*) AS n FROM slpc_work_items"), 2);
  assert.equal(store.groupItems(CHANNEL)[0]?.title, "Edited in BrewBot");
  db.close();
});

it("an item whose parent is in another group loses the link and is reported", async () => {
  await makeWorkspace();
  writeDatabase([
    { ...SHOP_ROWS[0], id: 41, spec_path: "InvertedPyramid/1.Codebase/projects/shop-web/plans/cart.reqs.md" },
    { ...SHOP_ROWS[1], id: 42, parent_id: 41, tags: "billing-api", spec_path: null },
  ]);
  const { db, store, importer } = brewbot();
  const report = await runImport(importer, ["billing-api"]);
  assert.deepEqual(report.items, { added: 1, existing: 0 });
  assert.ok(report.adjusted.some((entry) => entry.sourceId === 42 && entry.field === "parentId"));
  assert.equal(store.groupItems(CHANNEL)[0]?.parentId, null);
  db.close();
});

it("the unassigned group imports items with no project and no documents", async () => {
  await makeWorkspace();
  writeDatabase([{ ...ITEM_ROWS[0], id: 30, spec_path: null, description: "none", tags: "[]" }]);
  const { db, store, importer } = brewbot();
  const report = await runImport(importer, [], true);
  assert.deepEqual(report.items, { added: 1, existing: 0 });
  assert.deepEqual(report.documents, { added: 0, existing: 0 });
  assert.equal(store.groupItems(CHANNEL).length, 1);
  db.close();
});

it("Closed, Removed and Blocked keep their state, the waiting states become New", async () => {
  await makeWorkspace();
  writeDatabase([
    { ...ITEM_ROWS[0], id: 51, state: "Closed", spec_path: null, tags: "shop-web" },
    { ...ITEM_ROWS[0], id: 52, state: "Blocked", spec_path: null, tags: "shop-web" },
    { ...ITEM_ROWS[0], id: 53, state: "Removed", spec_path: null, tags: "shop-web" },
    { ...ITEM_ROWS[0], id: 54, state: "Resolved", spec_path: null, tags: "shop-web" },
  ]);
  const { db, store, importer } = brewbot();
  await runImport(importer, ["shop-web"]);
  const states = db
    .prepare("SELECT state FROM slpc_work_items ORDER BY id")
    .all()
    .map((row) => row.state);
  assert.deepEqual(states, ["Closed", "Blocked", "Removed", "New"]);
  assert.equal(
    store.groupItems(CHANNEL).every((item) => item.approvedAt === null),
    true,
  );
  db.close();
});

it("over-long values and a severity on a Task are cut or cleared and reported by field", async () => {
  await makeWorkspace();
  writeDatabase([
    {
      ...ITEM_ROWS[0],
      id: 60,
      title: "t".repeat(250),
      description: "d".repeat(4100),
      severity: "High",
      spec_path: null,
      tags: "shop-web",
    },
  ]);
  const { db, store, importer } = brewbot();
  const report = await runImport(importer, ["shop-web"]);
  const fields = report.adjusted.map((entry) => entry.field).sort();
  assert.deepEqual(fields, ["description", "severity", "title"]);
  const [item] = store.groupItems(CHANNEL);
  assert.equal(item?.title.length, 200);
  assert.equal(item?.description.length, 4000);
  assert.equal(item?.severity, null);
  db.close();
});

it("a failure midway leaves the database and the document folder as they were", async () => {
  await makeWorkspace();
  writeDatabase(SHOP_ROWS, (db) =>
    db
      .prepare(
        "INSERT INTO intervention (created_at, type, description, source, impact, work_item_id) VALUES (?, 'correction', 'note', 'human', '', 1)",
      )
      .run(NOW),
  );
  const { db, importer, documentsBase } = brewbot();
  db.exec(
    "CREATE TRIGGER forced_failure BEFORE INSERT ON slpc_interventions BEGIN SELECT RAISE(ABORT, 'forced'); END;",
  );
  const sourceBefore = await hashTree(root);
  const docsBefore = await listTree(documentsBase);
  const rowsBefore =
    count(db, "SELECT COUNT(*) AS n FROM slpc_work_items") +
    count(db, "SELECT COUNT(*) AS n FROM workspace_import_sources");
  await assert.rejects(runImport(importer, ["shop-web"]));
  assert.equal(
    count(db, "SELECT COUNT(*) AS n FROM slpc_work_items") +
      count(db, "SELECT COUNT(*) AS n FROM workspace_import_sources"),
    rowsBefore,
  );
  assert.deepEqual(await listTree(documentsBase), docsBefore);
  assert.deepEqual(await hashTree(root), sourceBefore);
  db.close();
});

it("a document with the same name and other content keeps the BrewBot copy and is reported as a conflict", async () => {
  await makeWorkspace();
  writeDatabase(SHOP_ROWS);
  const { db, importer, documentsBase } = brewbot();
  const folder = join(documentsBase, createHash("sha256").update(CHANNEL).digest("hex"), "shop-web", "docs");
  await mkdir(folder, { recursive: true });
  await writeFile(join(folder, "guide.md"), "mine");
  const report = await runImport(importer, ["shop-web"]);
  assert.deepEqual(report.conflicts, ["shop-web/docs/guide.md"]);
  assert.equal(await readFile(join(folder, "guide.md"), "utf8"), "mine");
  db.close();
});

it("copies documents into one folder per old project", async () => {
  await makeWorkspace();
  writeDatabase(SHOP_ROWS);
  const { db, importer, documentsBase } = brewbot();
  const report = await runImport(importer, ["shop-web", "billing-api"]);
  const folder = join(documentsBase, createHash("sha256").update(CHANNEL).digest("hex"));
  assert.deepEqual(await readFile(join(folder, "shop-web", "docs", "guide.md"), "utf8"), "guide");
  assert.deepEqual(await readFile(join(folder, "billing-api", "docs", "api.md"), "utf8"), "api");
  assert.equal(report.documents.added, 4);
  assert.ok(report.skipped.some((entry) => entry.kind === "file" && entry.reason === "over-1-mb"));
  assert.equal(
    await stat(join(folder, "billing-api", "docs", "big.md")).then(
      () => true,
      () => false,
    ),
    false,
  );
  assert.equal(
    await stat(join(folder, "shop-web", "docs", ".env.local")).then(
      () => true,
      () => false,
    ),
    false,
  );
  db.close();
});

it("importing one project and then both copies no document twice, and a spec path points at its copy", async () => {
  await makeWorkspace();
  writeDatabase(SHOP_ROWS);
  const { db, store, importer, documentsBase } = brewbot();
  const first = await runImport(importer, ["shop-web"]);
  const second = await runImport(importer, ["shop-web", "billing-api"]);
  assert.equal(second.documents.existing, first.documents.added);
  assert.deepEqual(second.conflicts, []);
  const specPath = store.groupItems(CHANNEL)[0]?.specPath ?? "";
  assert.equal(specPath, "shop-web/plans/cart.reqs.md");
  const folder = join(documentsBase, createHash("sha256").update(CHANNEL).digest("hex"));
  assert.equal(await readFile(join(folder, specPath), "utf8"), "plan");
  db.close();
});

it("the source folder is not changed by an import", async () => {
  await makeWorkspace();
  writeDatabase(SHOP_ROWS);
  const before = await hashTree(root);
  const { db, importer } = brewbot();
  await runImport(importer, ["shop-web", "billing-api"], true);
  assert.deepEqual(await hashTree(root), before);
  db.close();
});

it("an intervention with no work item is skipped with its own reason when no project is chosen, and never imported", async () => {
  await makeWorkspace();
  writeDatabase(SHOP_ROWS, (db) =>
    db
      .prepare(
        "INSERT INTO intervention (created_at, type, description, source, impact, work_item_id) VALUES (?, 'correction', 'loose note', 'human', '', NULL)",
      )
      .run(NOW),
  );
  const { db, importer } = brewbot();
  const without = await runImport(importer, ["shop-web"]);
  assert.equal(
    without.skipped.some((entry) => entry.reason === "no-work-item"),
    false,
  );
  const withUnassigned = await runImport(importer, [], true);
  const orphan = withUnassigned.skipped.filter((entry) => entry.reason === "no-work-item");
  assert.equal(orphan.length, 1);
  assert.equal(orphan[0]?.kind, "intervention");
  assert.equal(withUnassigned.interventions.added, 0);
  assert.equal(count(db, "SELECT COUNT(*) AS n FROM slpc_interventions WHERE description = 'loose note'"), 0);
  db.close();
});

it("choosing a folder that is not a workspace is refused", async () => {
  const { db, importer } = brewbot();
  await assert.rejects(importer.choose(join(base, "not-a-workspace")));
  db.close();
});

const OUT = resolve(import.meta.dirname, "../../..", ".brewbot-build", "workspace-import");
const report: { name: string; passed: boolean; error?: string }[] = [];
for (const [name, run] of cases) {
  await setUp();
  try {
    await run();
    report.push({ name, passed: true });
  } catch (error) {
    report.push({ name, passed: false, error: String(error) });
  } finally {
    await tearDown();
  }
}
await mkdir(OUT, { recursive: true });
await writeFile(join(OUT, "report.json"), `${JSON.stringify(report, null, 2)}\n`);
for (const entry of report)
  process.stdout.write(`${entry.passed ? "pass" : "FAIL"} ${entry.name} ${entry.error ?? ""}\n`);
process.stdout.write(`${report.filter((entry) => entry.passed).length}/${report.length} passed\n`);
process.exitCode = report.every((entry) => entry.passed) ? 0 : 1;
