// @vitest-environment node
import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it } from "vitest";
import { LATEST_SCHEMA_VERSION, migrateBrewBotDatabase } from "../brewbot-database-schema";

const databases: DatabaseSync[] = [];
afterEach(() => {
  for (const db of databases.splice(0)) db.close();
});

function openDatabase(): DatabaseSync {
  const db = new DatabaseSync(":memory:");
  databases.push(db);
  db.exec("PRAGMA foreign_keys = ON");
  migrateBrewBotDatabase(db);
  return db;
}

function addChannel(db: DatabaseSync, channelId: string): void {
  db.prepare("INSERT INTO projection_channels (channel_id, channel_json) VALUES (?, ?)").run(
    channelId,
    JSON.stringify({ channelId, members: [] }),
  );
}

describe("R-SW-03 channel_plugins table", () => {
  it("R-SW-03 creates the table as migration 91 with the columns and the composite primary key", () => {
    const db = openDatabase();

    expect(LATEST_SCHEMA_VERSION).toBe(91);
    const columns = db
      .prepare("PRAGMA table_info(channel_plugins)")
      .all()
      .map((row) => ({ name: String(row.name), pk: Number(row.pk) }));
    expect(columns.map((column) => column.name)).toEqual(["channel_id", "plugin_id", "revision", "installed_at"]);
    expect(columns.filter((column) => column.pk > 0).map((column) => column.name)).toEqual(["channel_id", "plugin_id"]);
  });

  it("R-SW-03 stores one row per group and plugin and rejects a second row for the same pair", () => {
    const db = openDatabase();
    addChannel(db, "group-demo");
    const insert = db.prepare(
      "INSERT INTO channel_plugins (channel_id, plugin_id, revision, installed_at) VALUES (?, ?, ?, ?)",
    );
    insert.run("group-demo", "slpc", "1", "2026-12-23T10:00:00.000Z");

    expect(() => insert.run("group-demo", "slpc", "2", "2026-12-23T11:00:00.000Z")).toThrow(/UNIQUE|PRIMARY KEY/u);
    expect(db.prepare("SELECT channel_id, plugin_id, revision, installed_at FROM channel_plugins").all()).toEqual([
      { channel_id: "group-demo", plugin_id: "slpc", revision: "1", installed_at: "2026-12-23T10:00:00.000Z" },
    ]);
  });

  it("R-SW-03 removes the rows of a group when the group row is deleted", () => {
    const db = openDatabase();
    addChannel(db, "group-demo");
    db.prepare("INSERT INTO channel_plugins (channel_id, plugin_id, revision, installed_at) VALUES (?, ?, ?, ?)").run(
      "group-demo",
      "slpc",
      "1",
      "2026-12-23T10:00:00.000Z",
    );

    db.prepare("DELETE FROM projection_channels WHERE channel_id = ?").run("group-demo");

    expect(db.prepare("SELECT COUNT(*) AS count FROM channel_plugins").get()).toEqual({ count: 0 });
  });
});
