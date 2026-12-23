import type { BrewBotMigration } from "./migration";

export const SLPC_CHANNEL_ROLES_SCHEMA_SQL = `
  CREATE TABLE IF NOT EXISTS slpc_channel_roles (
    channel_id TEXT NOT NULL REFERENCES projection_channels(channel_id) ON DELETE CASCADE,
    agent_id TEXT NOT NULL CHECK(length(agent_id) BETWEEN 1 AND 255),
    role TEXT NOT NULL CHECK(role IN ('supervisor', 'lead', 'peer', 'qc')),
    PRIMARY KEY(channel_id, agent_id)
  );
  CREATE UNIQUE INDEX IF NOT EXISTS slpc_channel_roles_one_lead ON slpc_channel_roles(channel_id) WHERE role = 'lead';
`;

export const migration: BrewBotMigration = {
  version: 89,
  name: "slpc-channel-roles",
  up: (db) => db.exec(SLPC_CHANNEL_ROLES_SCHEMA_SQL),
};
