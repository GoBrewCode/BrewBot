import type { BrewBotMigration } from "./migration";

export const AGENT_PLUGINS_SCHEMA_SQL = `
  CREATE TABLE IF NOT EXISTS agent_plugins (
    agent_id TEXT NOT NULL CHECK(length(agent_id) BETWEEN 1 AND 255),
    plugin_id TEXT NOT NULL CHECK(length(plugin_id) BETWEEN 1 AND 255),
    revision TEXT NOT NULL CHECK(length(revision) BETWEEN 1 AND 255),
    installed_at TEXT NOT NULL,
    PRIMARY KEY(agent_id, plugin_id)
  );
`;

export const migration: BrewBotMigration = {
  version: 92,
  name: "agent-plugins",
  up: (db) => db.exec(AGENT_PLUGINS_SCHEMA_SQL),
};
