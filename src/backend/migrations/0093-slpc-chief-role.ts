import type { DatabaseSync } from "node:sqlite";
import type { BrewBotMigration } from "./migration";

function allowChiefRole(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE slpc_channel_roles_v93 (
      channel_id TEXT NOT NULL REFERENCES projection_channels(channel_id) ON DELETE CASCADE,
      agent_id TEXT NOT NULL CHECK(length(agent_id) BETWEEN 1 AND 255),
      role TEXT NOT NULL CHECK(role IN ('supervisor', 'chief', 'lead', 'peer', 'qc')),
      PRIMARY KEY(channel_id, agent_id)
    );
    INSERT INTO slpc_channel_roles_v93 (channel_id, agent_id, role)
      SELECT channel_id, agent_id, role FROM slpc_channel_roles ORDER BY rowid;
    DROP TABLE slpc_channel_roles;
    ALTER TABLE slpc_channel_roles_v93 RENAME TO slpc_channel_roles;
    CREATE UNIQUE INDEX slpc_channel_roles_one_lead ON slpc_channel_roles(channel_id) WHERE role = 'lead';
  `);
}

export const migration: BrewBotMigration = {
  version: 93,
  name: "slpc-chief-role",
  up: allowChiefRole,
};
