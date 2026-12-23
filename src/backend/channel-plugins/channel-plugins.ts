import {
  type AgentPluginSkill,
  type ChannelPluginView,
  type MarketplaceSkillDetail,
  parsePluginSkillId,
  pluginSkillId,
} from "@brewbot/contracts/ipc";
import { Effect, Result, Semaphore } from "effect";
import type { ChannelPluginStore } from "./channel-plugins-store";

export type CauseFailure = { readonly cause: unknown };

interface ChannelPluginSource {
  get(
    pluginId: string,
  ): Effect.Effect<
    { id: string; name: string; version: string; revision: number; skills: { slug: string }[] },
    CauseFailure
  >;
  bundle(
    pluginId: string,
    slug: string,
  ): Effect.Effect<{ detail: MarketplaceSkillDetail; bytes: Uint8Array }, CauseFailure>;
}

interface ChannelPluginInstaller {
  pluginSkills(
    agentId: string,
  ): Effect.Effect<
    { skillId: string; version: number; state: "installed" | "modified" | "needs-repair" }[],
    CauseFailure
  >;
  installPluginSkill(input: {
    agentId: string;
    detail: MarketplaceSkillDetail;
    bundle: Uint8Array;
  }): Effect.Effect<"installed" | "satisfied", CauseFailure>;
  uninstall(input: { agentId: string; skillId: string }): Effect.Effect<void, CauseFailure>;
}

export interface ChannelPluginStatus {
  agentId: string;
  pluginId: string;
  state: "installed" | "failed";
  error: string | null;
}

export interface ChannelPluginDeps {
  store: ChannelPluginStore;
  source: ChannelPluginSource;
  installer: ChannelPluginInstaller;
  agentIds: () => string[];
  now: () => string;
  changed: () => void;
}

const AGENT_CONCURRENCY = 4;

function messageOf(failure: unknown): string {
  const cause = typeof failure === "object" && failure !== null && "cause" in failure ? failure.cause : failure;
  return cause instanceof Error ? cause.message : "error";
}

export class ChannelPlugins {
  readonly #gates = new Map<string, Semaphore.Semaphore>();
  readonly #statuses = new Map<string, ChannelPluginStatus[]>();
  readonly #channels = new Map<string, { members: string[]; archived: boolean }>();

  constructor(private readonly deps: ChannelPluginDeps) {}

  install(channelId: string, pluginId: string, revision: number): Effect.Effect<void> {
    return Effect.suspend(() => {
      const added = this.deps.store.install(channelId, pluginId, String(revision), this.deps.now());
      this.remember(channelId);
      return added ? this.reconcileAgents(this.deps.store.memberAgentIds(channelId)) : Effect.void;
    });
  }

  uninstall(channelId: string, pluginId: string): Effect.Effect<void> {
    return Effect.suspend(() => {
      const removed = this.deps.store.uninstall(channelId, pluginId);
      return removed ? this.reconcileAgents(this.deps.store.memberAgentIds(channelId)) : Effect.void;
    });
  }

  agentInstall(agentId: string, pluginId: string, revision: number): Effect.Effect<void> {
    return Effect.suspend(() => {
      const added = this.deps.store.installForAgent(agentId, pluginId, String(revision), this.deps.now());
      return added ? this.reconcileAgents([agentId]) : Effect.void;
    });
  }

  agentUninstall(agentId: string, pluginId: string): Effect.Effect<void> {
    return Effect.suspend(() => {
      const removed = this.deps.store.uninstallForAgent(agentId, pluginId);
      return removed ? this.reconcileAgents([agentId]) : Effect.void;
    });
  }

  agentRetry(agentId: string): Effect.Effect<void> {
    return this.reconcileAgents([agentId]);
  }

  hasAgent(agentId: string): boolean {
    return this.deps.agentIds().includes(agentId);
  }

  agentUsage(pluginId: string): string[] {
    return this.agentsOfPlugin(pluginId).sort();
  }

  retry(input: { channelId: string; agentId?: string }): Effect.Effect<void> {
    return this.reconcileAgents(input.agentId ? [input.agentId] : this.deps.store.memberAgentIds(input.channelId));
  }

  membersChanged(agentIds: readonly string[]): Effect.Effect<void> {
    return this.reconcileAgents(agentIds);
  }

  pluginUpdated(pluginId: string, revision: number): Effect.Effect<void> {
    return Effect.suspend(() => {
      this.deps.store.setRevision(pluginId, String(revision));
      const agents = this.agentsOfPlugin(pluginId);
      return this.reconcileAgents(agents);
    });
  }

  pluginRemoved(pluginId: string): Effect.Effect<void> {
    return Effect.suspend(() => {
      const agents = this.agentsOfPlugin(pluginId);
      this.deps.store.removeEverywhere(pluginId);
      return this.reconcileAgents(agents);
    });
  }

  channelChanged(channelId: string): Effect.Effect<void> {
    return Effect.suspend(() => {
      const before = this.#channels.get(channelId) ?? null;
      const now = this.deps.store.channelState(channelId);
      if (now) this.#channels.set(channelId, now);
      else this.#channels.delete(channelId);
      if (before === null && this.deps.store.forChannel(channelId).length === 0) return Effect.void;
      if (before && now && before.archived === now.archived && before.members.join("\n") === now.members.join("\n"))
        return Effect.void;
      return this.reconcileAgents([...new Set([...(before?.members ?? []), ...(now?.members ?? [])])]);
    });
  }

  startup(): Effect.Effect<void> {
    return Effect.suspend(() => {
      for (const channelId of this.deps.store.channelIds()) this.remember(channelId);
      return this.reconcileAgents(this.deps.agentIds());
    });
  }

  private remember(channelId: string): void {
    const state = this.deps.store.channelState(channelId);
    if (state) this.#channels.set(channelId, state);
  }

  views(channelId: string): Effect.Effect<ChannelPluginView[]> {
    return Effect.gen({ self: this }, function* () {
      const members = new Set(this.deps.store.memberAgentIds(channelId));
      const views: ChannelPluginView[] = [];
      for (const row of this.deps.store.forChannel(channelId)) {
        const found = yield* Effect.result(this.deps.source.get(row.pluginId));
        if (Result.isFailure(found)) continue;
        views.push({
          pluginId: row.pluginId,
          name: found.success.name,
          version: found.success.version,
          revision: found.success.revision,
          installedAt: row.installedAt,
          agents: this.statuses().filter((status) => status.pluginId === row.pluginId && members.has(status.agentId)),
        });
      }
      return views;
    });
  }

  usage(pluginId: string): string[] {
    return this.deps.store.channelsWithPlugin(pluginId);
  }

  forAgent(agentId: string): Effect.Effect<AgentPluginSkill[], CauseFailure> {
    return Effect.map(this.deps.installer.pluginSkills(agentId), (skills) => {
      const own = new Set(this.deps.store.agentPluginIds(agentId));
      const statuses = this.statuses(agentId);
      const origin = (pluginId: string) => ({
        channels: this.deps.store.channelsForAgent(agentId, pluginId),
        own: own.has(pluginId),
        error: statuses.find((status) => status.pluginId === pluginId)?.error ?? null,
      });
      const present = skills.flatMap((skill): AgentPluginSkill[] => {
        const parsed = parsePluginSkillId(skill.skillId);
        if (!parsed) return [];
        const { pluginId, slug } = parsed;
        return [
          { skillId: skill.skillId, pluginId, slug, version: skill.version, state: skill.state, ...origin(pluginId) },
        ];
      });
      const shown = new Set(present.map((skill) => skill.pluginId));
      const missing = this.deps.store
        .wantedPluginIds(agentId)
        .filter((pluginId) => !shown.has(pluginId))
        .map(
          (pluginId): AgentPluginSkill => ({
            skillId: `plugin:${pluginId}`,
            pluginId,
            slug: "",
            version: 0,
            state: "needs-repair",
            ...origin(pluginId),
          }),
        );
      return [...present, ...missing];
    });
  }

  statuses(agentId?: string): ChannelPluginStatus[] {
    const all = [...this.#statuses.values()].flat();
    return agentId ? all.filter((status) => status.agentId === agentId) : all;
  }

  private agentsOfPlugin(pluginId: string): string[] {
    return [
      ...new Set([
        ...this.deps.store.agentsWithOwnPlugin(pluginId),
        ...this.deps.store
          .channelsWithPlugin(pluginId)
          .flatMap((channelId) => this.deps.store.memberAgentIds(channelId)),
      ]),
    ];
  }

  reconcileAgents(agentIds: readonly string[]): Effect.Effect<void> {
    const unique = [...new Set(agentIds)];
    return Effect.gen({ self: this }, function* () {
      const before = JSON.stringify(this.statuses());
      yield* Effect.forEach(unique, (agentId) => this.reconcileAgent(agentId), {
        concurrency: AGENT_CONCURRENCY,
        discard: true,
      });
      if (JSON.stringify(this.statuses()) !== before) this.deps.changed();
    });
  }

  private reconcileAgent(agentId: string): Effect.Effect<void> {
    const gate = this.#gates.get(agentId) ?? Semaphore.makeUnsafe(1);
    this.#gates.set(agentId, gate);
    return gate.withPermit(
      Effect.gen({ self: this }, function* () {
        const wanted = this.deps.store.wantedPluginIds(agentId);
        const failures = new Map<string, string>();
        const desired = new Map<string, { pluginId: string; slug: string; revision: number }>();
        for (const pluginId of wanted) {
          const found = yield* Effect.result(this.deps.source.get(pluginId));
          if (Result.isFailure(found)) {
            failures.set(pluginId, messageOf(found.failure));
            continue;
          }
          for (const skill of found.success.skills) {
            desired.set(pluginSkillId(pluginId, skill.slug), {
              pluginId,
              slug: skill.slug,
              revision: found.success.revision,
            });
          }
        }
        const installed = yield* Effect.result(this.deps.installer.pluginSkills(agentId));
        if (Result.isFailure(installed)) {
          this.#statuses.set(agentId, this.statusList(agentId, wanted, failures, messageOf(installed.failure)));
          return;
        }
        for (const skill of installed.success) {
          if (desired.has(skill.skillId)) continue;
          const parsed = parsePluginSkillId(skill.skillId);
          if (!parsed) continue;
          const removed = yield* Effect.result(this.deps.installer.uninstall({ agentId, skillId: skill.skillId }));
          if (Result.isFailure(removed)) failures.set(parsed.pluginId, messageOf(removed.failure));
        }
        const current = new Map(installed.success.map((skill) => [skill.skillId, skill]));
        for (const [skillId, want] of desired) {
          const have = current.get(skillId);
          if (have && have.version === want.revision && have.state !== "needs-repair") continue;
          const source = yield* Effect.result(this.deps.source.bundle(want.pluginId, want.slug));
          if (Result.isFailure(source)) {
            failures.set(want.pluginId, messageOf(source.failure));
            continue;
          }
          const result = yield* Effect.result(
            this.deps.installer.installPluginSkill({
              agentId,
              detail: source.success.detail,
              bundle: source.success.bytes,
            }),
          );
          if (Result.isFailure(result)) failures.set(want.pluginId, messageOf(result.failure));
        }
        this.#statuses.set(agentId, this.statusList(agentId, wanted, failures, null));
      }),
    );
  }

  private statusList(
    agentId: string,
    wanted: readonly string[],
    failures: ReadonlyMap<string, string>,
    everything: string | null,
  ): ChannelPluginStatus[] {
    return wanted.map((pluginId) => {
      const error = everything ?? failures.get(pluginId) ?? null;
      return { agentId, pluginId, state: error === null ? "installed" : "failed", error };
    });
  }
}
