import type { BrewBotMigration } from "./migration";

export const CHANNEL_PLUGINS_SCHEMA_SQL = `
  CREATE TABLE IF NOT EXISTS channel_plugins (
    channel_id TEXT NOT NULL REFERENCES projection_channels(channel_id) ON DELETE CASCADE,
    plugin_id TEXT NOT NULL CHECK(length(plugin_id) BETWEEN 1 AND 255),
    revision TEXT NOT NULL CHECK(length(revision) BETWEEN 1 AND 255),
    installed_at TEXT NOT NULL,
    PRIMARY KEY(channel_id, plugin_id)
  );
`;

export const migration: BrewBotMigration = {
  version: 91,
  name: "channel-plugins",
  up: (db) => db.exec(CHANNEL_PLUGINS_SCHEMA_SQL),
};
