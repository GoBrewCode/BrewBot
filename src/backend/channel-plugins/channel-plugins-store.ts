import type { DatabaseSync, SQLInputValue } from "node:sqlite";
import { databaseRows, objectValue, requiredStringColumn } from "../database/database-rows";

export interface ChannelPluginRow {
  channelId: string;
  pluginId: string;
  revision: string;
  installedAt: string;
}

const LIVE_MEMBERS = `FROM channel_plugins cp
  JOIN projection_channels pc ON pc.channel_id = cp.channel_id,
  json_each(pc.channel_json, '$.members') m
  WHERE COALESCE(json_extract(pc.channel_json, '$.archived'), 0) != 1`;

export class ChannelPluginStore {
  constructor(private readonly db: DatabaseSync) {}

  install(channelId: string, pluginId: string, revision: string, installedAt: string): boolean {
    const result = this.db
      .prepare(
        "INSERT OR IGNORE INTO channel_plugins (channel_id, plugin_id, revision, installed_at) VALUES (?, ?, ?, ?)",
      )
      .run(channelId, pluginId, revision, installedAt);
    return result.changes > 0;
  }

  uninstall(channelId: string, pluginId: string): boolean {
    const result = this.db
      .prepare("DELETE FROM channel_plugins WHERE channel_id = ? AND plugin_id = ?")
      .run(channelId, pluginId);
    return result.changes > 0;
  }

  installForAgent(agentId: string, pluginId: string, revision: string, installedAt: string): boolean {
    const result = this.db
      .prepare("INSERT OR IGNORE INTO agent_plugins (agent_id, plugin_id, revision, installed_at) VALUES (?, ?, ?, ?)")
      .run(agentId, pluginId, revision, installedAt);
    return result.changes > 0;
  }

  uninstallForAgent(agentId: string, pluginId: string): boolean {
    const result = this.db
      .prepare("DELETE FROM agent_plugins WHERE agent_id = ? AND plugin_id = ?")
      .run(agentId, pluginId);
    return result.changes > 0;
  }

  agentPluginIds(agentId: string): string[] {
    return this.strings("SELECT plugin_id AS value FROM agent_plugins WHERE agent_id = ? ORDER BY plugin_id", [
      agentId,
    ]);
  }

  removeAgent(agentId: string): void {
    this.db.prepare("DELETE FROM agent_plugins WHERE agent_id = ?").run(agentId);
  }

  forChannel(channelId: string): ChannelPluginRow[] {
    return this.query(
      "SELECT channel_id, plugin_id, revision, installed_at FROM channel_plugins WHERE channel_id = ? ORDER BY plugin_id",
      [channelId],
    ).map((row) => ({
      channelId: requiredStringColumn(row, "channel_id"),
      pluginId: requiredStringColumn(row, "plugin_id"),
      revision: requiredStringColumn(row, "revision"),
      installedAt: requiredStringColumn(row, "installed_at"),
    }));
  }

  agentsWithOwnPlugin(pluginId: string): string[] {
    return this.strings("SELECT agent_id AS value FROM agent_plugins WHERE plugin_id = ? ORDER BY agent_id", [
      pluginId,
    ]);
  }

  channelsWithPlugin(pluginId: string): string[] {
    return this.strings("SELECT channel_id AS value FROM channel_plugins WHERE plugin_id = ? ORDER BY channel_id", [
      pluginId,
    ]);
  }

  channelIds(): string[] {
    return this.strings("SELECT DISTINCT channel_id AS value FROM channel_plugins ORDER BY channel_id", []);
  }

  channelsForAgent(agentId: string, pluginId: string): { id: string; name: string }[] {
    return this.query(
      `SELECT cp.channel_id, json_extract(pc.channel_json, '$.name') AS name ${LIVE_MEMBERS}
       AND json_extract(m.value, '$.agentId') = ? AND cp.plugin_id = ? ORDER BY name`,
      [agentId, pluginId],
    ).map((row) => ({ id: requiredStringColumn(row, "channel_id"), name: requiredStringColumn(row, "name") }));
  }

  setRevision(pluginId: string, revision: string): void {
    this.db.prepare("UPDATE channel_plugins SET revision = ? WHERE plugin_id = ?").run(revision, pluginId);
    this.db.prepare("UPDATE agent_plugins SET revision = ? WHERE plugin_id = ?").run(revision, pluginId);
  }

  removeEverywhere(pluginId: string): string[] {
    const channels = this.channelsWithPlugin(pluginId);
    this.db.prepare("DELETE FROM channel_plugins WHERE plugin_id = ?").run(pluginId);
    this.db.prepare("DELETE FROM agent_plugins WHERE plugin_id = ?").run(pluginId);
    return channels;
  }

  wantedPluginIds(agentId: string): string[] {
    return this.strings(
      `SELECT plugin_id AS value FROM agent_plugins WHERE agent_id = ?
       UNION SELECT cp.plugin_id AS value ${LIVE_MEMBERS} AND json_extract(m.value, '$.agentId') = ?
       ORDER BY value`,
      [agentId, agentId],
    );
  }

  agentIdsWithPlugins(): string[] {
    return this.strings(
      `SELECT agent_id AS value FROM agent_plugins
       UNION SELECT json_extract(m.value, '$.agentId') AS value ${LIVE_MEMBERS}
       ORDER BY value`,
      [],
    );
  }

  memberAgentIds(channelId: string): string[] {
    return this.strings(
      "SELECT json_extract(m.value, '$.agentId') AS value FROM projection_channels pc, json_each(pc.channel_json, '$.members') m WHERE pc.channel_id = ?",
      [channelId],
    );
  }

  channelState(channelId: string): { members: string[]; archived: boolean } | null {
    const row = this.query("SELECT channel_json AS value FROM projection_channels WHERE channel_id = ?", [
      channelId,
    ])[0];
    if (!row) return null;
    const parsed = objectValue(JSON.parse(requiredStringColumn(row, "value")));
    return { members: this.memberAgentIds(channelId), archived: parsed?.archived === true };
  }

  channelExists(channelId: string): boolean {
    return this.db.prepare("SELECT 1 FROM projection_channels WHERE channel_id = ?").get(channelId) !== undefined;
  }

  private query(sql: string, params: SQLInputValue[]) {
    return databaseRows(this.db.prepare(sql).all(...params));
  }

  private strings(sql: string, params: SQLInputValue[]): string[] {
    return this.query(sql, params).map((row) => requiredStringColumn(row, "value"));
  }
}
