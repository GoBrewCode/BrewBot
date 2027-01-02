import type { DatabaseSync, SQLInputValue } from "node:sqlite";
import { parseSlpcProjectEventDetail, type SlpcProjectEventTag, slpcProjectEventDetail } from "@brewbot/contracts/ipc";
import type { DynamicRecord } from "@brewbot/contracts/runtime-values";
import {
  checkedColumn,
  databaseRow,
  databaseRows,
  optionalNumberColumn,
  optionalStringColumn,
  placeholders,
  requiredNumberColumn,
  requiredStringColumn,
} from "../database/database-rows";
import { withTransaction } from "../database/sqlite-transaction";
import { QC_DEFECT, SYSTEM_ACTOR } from "./slpc-review";
import { allowedNextStates, validateTransition } from "./slpc-rules";
import {
  SLPC_ACTIVITY_EVENTS,
  SLPC_INTERVENTION_SOURCES,
  SLPC_INTERVENTION_TYPES,
  SLPC_LANES,
  SLPC_PAGE_SIZE,
  SLPC_PRIORITIES,
  SLPC_ROLES,
  SLPC_SEVERITIES,
  SLPC_STATES,
  SLPC_TASK_OUTCOMES,
  SLPC_TYPES,
  type SlpcActivity,
  type SlpcActivityEvent,
  type SlpcChannelRole,
  type SlpcCompanyRole,
  type SlpcDepartmentCounts,
  type SlpcIntake,
  type SlpcIntervention,
  type SlpcInterventionSource,
  type SlpcInterventionType,
  type SlpcItemDetail,
  type SlpcItemFilter,
  type SlpcLane,
  type SlpcLeader,
  type SlpcListItem,
  type SlpcPage,
  type SlpcPriority,
  type SlpcRole,
  type SlpcSeverity,
  type SlpcState,
  type SlpcTaskOutcome,
  type SlpcType,
  type SlpcWorkItem,
} from "./slpc-schema";

export type SlpcStoreErrorCode =
  | "error.slpc.invalid"
  | "error.slpc.missing"
  | "error.slpc.transition"
  | "error.slpc.approval"
  | "error.slpc.notApproved"
  | "error.slpc.locked"
  | "error.slpc.role"
  | "error.slpc.assignee"
  | "error.slpc.changed"
  | "error.slpc.supervisor"
  | "error.slpc.notVerified"
  | "error.slpc.notResolved"
  | "error.slpc.openChildren"
  | "error.slpc.verdict"
  | "error.slpc.needsPerson"
  | "error.slpc.team";

export class SlpcStoreError extends Error {
  readonly code: SlpcStoreErrorCode;
  readonly allowed: readonly SlpcState[];

  constructor(code: SlpcStoreErrorCode, message: string, allowed: readonly SlpcState[] = []) {
    super(message);
    this.name = "SlpcStoreError";
    this.code = code;
    this.allowed = allowed;
  }
}

export interface SlpcCreateInput {
  readonly type: SlpcType;
  readonly title: string;
  readonly description?: string;
  readonly acceptanceCriteria?: string;
  readonly priority?: SlpcPriority;
  readonly severity?: SlpcSeverity | null;
  readonly parentId?: number | null;
  readonly worktreePath?: string | null;
  readonly worktreeBranch?: string | null;
  readonly specPath?: string | null;
  readonly channelId?: string | null;
  readonly goal?: boolean;
}

export interface SlpcUpdatePatch {
  readonly title?: string;
  readonly description?: string;
  readonly acceptanceCriteria?: string;
  readonly priority?: SlpcPriority;
  readonly severity?: SlpcSeverity | null;
  readonly parentId?: number | null;
  readonly worktreePath?: string | null;
  readonly worktreeBranch?: string | null;
  readonly specPath?: string | null;
}

export type SlpcAssignee = { readonly agentId: string } | { readonly label: string } | null;

export interface SlpcInterventionInput {
  readonly workItemId?: number | null;
  readonly type: SlpcInterventionType;
  readonly source: SlpcInterventionSource;
  readonly description: string;
  readonly impact?: string;
}

export interface SlpcIntakeInput {
  readonly workType: SlpcType;
  readonly summary: string;
  readonly lane: SlpcLane;
  readonly createItem: boolean;
  readonly parentId?: number | null;
  readonly channelId?: string | null;
  readonly goal?: boolean;
}

export interface SlpcIntakeResult {
  readonly intake: SlpcIntake;
  readonly item: SlpcWorkItem | null;
}

export interface SlpcImportItemInput {
  readonly type: SlpcType;
  readonly title: string;
  readonly description: string;
  readonly acceptanceCriteria: string;
  readonly state: SlpcState;
  readonly priority: SlpcPriority;
  readonly severity: SlpcSeverity | null;
  readonly parentId: number | null;
  readonly specPath: string | null;
  readonly channelId: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly detail: string;
}

export interface SlpcImportInterventionInput {
  readonly workItemId: number;
  readonly type: SlpcInterventionType;
  readonly source: SlpcInterventionSource;
  readonly description: string;
  readonly impact: string;
  readonly createdAt: string;
}

type EditableField =
  | "title"
  | "description"
  | "acceptanceCriteria"
  | "priority"
  | "severity"
  | "parentId"
  | "worktreePath"
  | "worktreeBranch"
  | "specPath";
type EditableValues = Pick<SlpcWorkItem, EditableField>;

const EDITABLE_FIELDS: readonly EditableField[] = [
  "title",
  "description",
  "acceptanceCriteria",
  "priority",
  "severity",
  "parentId",
  "worktreePath",
  "worktreeBranch",
  "specPath",
];

const ITEM_COLUMNS = `id, type, title, description, acceptance_criteria, state, priority, severity, parent_id,
  assignee_agent_id, assignee_label, worktree_path, worktree_branch, spec_path, channel_id, root_task_id,
  approved_at, approved_by, goal, task_outcome, qc_task_id, created_at, updated_at`;
const CHILD_COUNTS = `LEFT JOIN (SELECT parent_id AS owner_id, COUNT(*) AS child_total, SUM(state = 'Closed') AS child_done
  FROM slpc_work_items WHERE parent_id IS NOT NULL AND state <> 'Removed' GROUP BY parent_id) AS kids
  ON kids.owner_id = slpc_work_items.id`;
const CONTENT_FIELDS: readonly EditableField[] = ["title", "description", "acceptanceCriteria"];
const ACTIVITY_COLUMNS = "id, work_item_id, actor, event, old_state, new_state, detail, created_at";
const INTERVENTION_COLUMNS = "id, work_item_id, type, source, description, impact, created_at";

const PENDING_APPROVAL_SQL = `channel_id IS NOT NULL AND approved_at IS NULL AND goal = 0
  AND state IN ('New', 'Accepted', 'Active', 'Blocked')`;

const IS_DEFECT = `type = 'Bug' AND EXISTS (SELECT 1 FROM slpc_work_item_activity AS made
  WHERE made.work_item_id = slpc_work_items.id AND made.actor = '${SYSTEM_ACTOR}' AND made.detail = '${QC_DEFECT}')`;

const LEADER_DAYS = 7;

const ROLE_TYPES: Readonly<Record<SlpcRole, readonly SlpcType[]>> = {
  supervisor: ["Epic"],
  chief: [],
  lead: ["Feature", "User Story", "Technical Story"],
  peer: ["Task"],
  qc: ["Bug", "Testcase"],
};

export class SlpcStore {
  readonly #db: DatabaseSync;
  readonly #now: () => string;

  constructor(db: DatabaseSync, now: () => string) {
    this.#db = db;
    this.#now = now;
  }

  // ---- writes -------------------------------------------------------------------------------

  create(input: SlpcCreateInput, actor: string): SlpcWorkItem {
    const actorName = textLength(actor, "actor", 1, 255);
    const channelId = this.#groupForChild(input.parentId ?? null, input.channelId ?? null);
    const values = this.#validate(
      input.type,
      {
        title: input.title,
        description: input.description ?? "",
        acceptanceCriteria: input.acceptanceCriteria ?? "",
        priority: input.priority ?? "P2",
        severity: input.severity ?? null,
        parentId: input.parentId ?? null,
        worktreePath: input.worktreePath ?? null,
        worktreeBranch: input.worktreeBranch ?? null,
        specPath: input.specPath ?? null,
      },
      null,
    );
    const at = this.#now();
    return withTransaction(this.#db, () => {
      const result = this.#db
        .prepare(
          `INSERT INTO slpc_work_items (type, title, description, acceptance_criteria, state, priority, severity,
            parent_id, worktree_path, worktree_branch, spec_path, channel_id, goal, created_at, updated_at)
           VALUES (?, ?, ?, ?, 'New', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          input.type,
          values.title,
          values.description,
          values.acceptanceCriteria,
          values.priority,
          values.severity,
          values.parentId,
          values.worktreePath,
          values.worktreeBranch,
          values.specPath,
          channelId,
          input.goal ? 1 : 0,
          at,
          at,
        );
      const id = Number(result.lastInsertRowid);
      this.#activity(id, actorName, "updated", at, "created");
      return this.#requireItem(id);
    });
  }

  update(id: number, patch: SlpcUpdatePatch, actor: string): SlpcWorkItem {
    const actorName = textLength(actor, "actor", 1, 255);
    return withTransaction(this.#db, () => {
      const current = this.#requireItem(id);
      const currentValues = editableValues(current);
      const next = this.#validate(current.type, applyPatch(currentValues, patch), id);
      const changed = EDITABLE_FIELDS.filter((field) => !Object.is(next[field], currentValues[field]));
      if (changed.length === 0) return current;
      if (next.parentId !== null && next.parentId !== current.parentId) {
        const parent = this.#requireItem(next.parentId);
        if (parent.channelId !== null && parent.channelId !== current.channelId) {
          throw new SlpcStoreError("error.slpc.invalid", "A work item of another group cannot be the parent.");
        }
      }
      const at = this.#now();
      this.#db
        .prepare(
          `UPDATE slpc_work_items SET title = ?, description = ?, acceptance_criteria = ?, priority = ?,
            severity = ?, parent_id = ?, worktree_path = ?, worktree_branch = ?, spec_path = ?, updated_at = ?
           WHERE id = ?`,
        )
        .run(
          next.title,
          next.description,
          next.acceptanceCriteria,
          next.priority,
          next.severity,
          next.parentId,
          next.worktreePath,
          next.worktreeBranch,
          next.specPath,
          at,
          id,
        );
      this.#activity(id, actorName, "updated", at, changed.join(", "));
      if (changed.some((field) => CONTENT_FIELDS.includes(field))) this.#clearApproval(current, actorName, at);
      return this.#requireItem(id);
    });
  }

  assign(id: number, assignee: SlpcAssignee, actor: string): SlpcWorkItem {
    const actorName = textLength(actor, "actor", 1, 255);
    const agentId = assignee && "agentId" in assignee ? textLength(assignee.agentId, "agentId", 1, 255) : null;
    const label = assignee && "label" in assignee ? textLength(assignee.label.trim(), "label", 1, 200) : null;
    return withTransaction(this.#db, () => {
      const current = this.#requireItem(id);
      if (current.assigneeAgentId === agentId && current.assigneeLabel === label) return current;
      const at = this.#now();
      this.#db
        .prepare("UPDATE slpc_work_items SET assignee_agent_id = ?, assignee_label = ?, updated_at = ? WHERE id = ?")
        .run(agentId, label, at, id);
      const detail = agentId ? `agent:${agentId}` : label ? `label:${label}` : "unassigned";
      this.#activity(id, actorName, "assigned", at, detail);
      this.#clearApproval(current, actorName, at);
      return this.#requireItem(id);
    });
  }

  transition(id: number, to: SlpcState, actor: string): SlpcWorkItem {
    const actorName = textLength(actor, "actor", 1, 255);
    requireEnum(to, SLPC_STATES, "state");
    return withTransaction(this.#db, () => {
      const current = this.#requireItem(id);
      const result = validateTransition(current.type, current.state, to);
      if (!result.ok) {
        throw new SlpcStoreError(
          result.code,
          `${current.type} cannot move from ${current.state} to ${to}.`,
          result.allowed,
        );
      }
      if (!result.changed) return current;
      const at = this.#now();
      this.#db.prepare("UPDATE slpc_work_items SET state = ?, updated_at = ? WHERE id = ?").run(to, at, id);
      this.#activity(id, actorName, "state_changed", at, "", current.state, to);
      return this.#requireItem(id);
    });
  }

  addIntervention(input: SlpcInterventionInput, actor: string): SlpcIntervention {
    const actorName = textLength(actor, "actor", 1, 255);
    requireEnum(input.type, SLPC_INTERVENTION_TYPES, "type");
    requireEnum(input.source, SLPC_INTERVENTION_SOURCES, "source");
    const description = textLength(input.description.trim(), "description", 1, 4000);
    const impact = textLength(input.impact ?? "", "impact", 0, 4000);
    const workItemId = input.workItemId ?? null;
    return withTransaction(this.#db, () => {
      if (workItemId !== null) this.#requireItem(workItemId);
      const at = this.#now();
      const result = this.#db
        .prepare(
          "INSERT INTO slpc_interventions (work_item_id, type, source, description, impact, created_at) VALUES (?, ?, ?, ?, ?, ?)",
        )
        .run(workItemId, input.type, input.source, description, impact, at);
      if (workItemId !== null) {
        this.#activity(workItemId, actorName, "intervention", at, `${input.type} from ${input.source}`);
        if (input.type === "approval") {
          this.#db
            .prepare("UPDATE slpc_work_items SET approved_at = ?, approved_by = ? WHERE id = ?")
            .run(at, actorName, workItemId);
        }
      }
      return this.#intervention(Number(result.lastInsertRowid));
    });
  }

  addIntake(input: SlpcIntakeInput, actor: string): SlpcIntakeResult {
    const actorName = textLength(actor, "actor", 1, 255);
    requireEnum(input.workType, SLPC_TYPES, "workType");
    requireEnum(input.lane, SLPC_LANES, "lane");
    const summary = textLength(input.summary.trim(), "summary", 1, 4000);
    if (!input.createItem && input.parentId != null) {
      throw new SlpcStoreError("error.slpc.invalid", "parentId needs createItem.");
    }
    return withTransaction(this.#db, () => {
      let item: SlpcWorkItem | null = null;
      if (input.createItem) {
        // Title is the first 200 characters; the full summary becomes the description when longer.
        const chars = Array.from(summary);
        item = this.create(
          {
            type: input.workType,
            title: chars.slice(0, 200).join(""),
            description: chars.length > 200 ? summary : "",
            parentId: input.parentId ?? null,
            channelId: input.channelId ?? null,
            goal: input.goal ?? false,
          },
          actorName,
        );
      }
      const at = this.#now();
      const result = this.#db
        .prepare("INSERT INTO slpc_intakes (work_type, summary, lane, work_item_id, created_at) VALUES (?, ?, ?, ?, ?)")
        .run(input.workType, summary, input.lane, item?.id ?? null, at);
      return { intake: this.#intake(Number(result.lastInsertRowid)), item };
    });
  }

  /** An item brought in from another workspace. Keeps its times and never approves it: approval stays a person's call. */
  importItem(input: SlpcImportItemInput, actor: string): SlpcWorkItem {
    const actorName = textLength(actor, "actor", 1, 255);
    requireEnum(input.state, SLPC_STATES, "state");
    const values = this.#validate(
      input.type,
      {
        title: input.title,
        description: input.description,
        acceptanceCriteria: input.acceptanceCriteria,
        priority: input.priority,
        severity: input.severity,
        parentId: input.parentId,
        worktreePath: null,
        worktreeBranch: null,
        specPath: input.specPath,
      },
      null,
    );
    this.#requireChannel(input.channelId);
    return withTransaction(this.#db, () => {
      const result = this.#db
        .prepare(
          `INSERT INTO slpc_work_items (type, title, description, acceptance_criteria, state, priority, severity,
            parent_id, spec_path, channel_id, goal, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
        )
        .run(
          input.type,
          values.title,
          values.description,
          values.acceptanceCriteria,
          input.state,
          values.priority,
          values.severity,
          values.parentId,
          values.specPath,
          input.channelId,
          input.createdAt,
          input.updatedAt,
        );
      const id = Number(result.lastInsertRowid);
      this.#activity(id, actorName, "updated", this.#now(), input.detail);
      return this.#requireItem(id);
    });
  }

  /** An intervention brought in from another workspace. Keeps its time; an approval type does not approve the item. */
  importIntervention(input: SlpcImportInterventionInput, actor: string): SlpcIntervention {
    const actorName = textLength(actor, "actor", 1, 255);
    requireEnum(input.type, SLPC_INTERVENTION_TYPES, "type");
    requireEnum(input.source, SLPC_INTERVENTION_SOURCES, "source");
    const description = textLength(input.description.trim(), "description", 1, 4000);
    const impact = textLength(input.impact, "impact", 0, 4000);
    return withTransaction(this.#db, () => {
      this.#requireItem(input.workItemId);
      const result = this.#db
        .prepare(
          "INSERT INTO slpc_interventions (work_item_id, type, source, description, impact, created_at) VALUES (?, ?, ?, ?, ?, ?)",
        )
        .run(input.workItemId, input.type, input.source, description, impact, input.createdAt);
      this.#activity(input.workItemId, actorName, "intervention", this.#now(), `${input.type} from ${input.source}`);
      return this.#intervention(Number(result.lastInsertRowid));
    });
  }

  /** True for an item that came in through a workspace import. Automatic approval skips these. */
  isImported(id: number): boolean {
    return (
      databaseRow(
        this.#db.prepare("SELECT 1 AS found FROM workspace_import_sources WHERE work_item_id = ? LIMIT 1").get(id),
      ) !== null
    );
  }

  // ---- reads --------------------------------------------------------------------------------

  listItems(filter: SlpcItemFilter = {}, page = 1): SlpcPage<SlpcListItem> {
    if (!Number.isInteger(page) || page < 1) throw new SlpcStoreError("error.slpc.invalid", "page must be 1 or more.");
    const where: string[] = [];
    const params: SQLInputValue[] = [];
    if (filter.state === undefined) where.push("state <> 'Removed'");
    else {
      requireEnum(filter.state, SLPC_STATES, "state");
      where.push("state = ?");
      params.push(filter.state);
    }
    if (filter.type !== undefined) {
      requireEnum(filter.type, SLPC_TYPES, "type");
      where.push("type = ?");
      params.push(filter.type);
    }
    if (filter.role !== undefined) {
      requireEnum(filter.role, SLPC_ROLES, "role");
      const types = ROLE_TYPES[filter.role];
      where.push(`type IN (${placeholders(types)})`);
      params.push(...types);
    }
    if (filter.channelId !== undefined) {
      where.push("channel_id = ?");
      params.push(filter.channelId);
    }
    if (filter.parentId !== undefined) {
      where.push("parent_id = ?");
      params.push(filter.parentId);
    }
    if (filter.assigneeAgentId !== undefined) {
      where.push("assignee_agent_id = ?");
      params.push(filter.assigneeAgentId);
    }
    if (filter.assigneeLabel !== undefined) {
      where.push("assignee_label = ?");
      params.push(filter.assigneeLabel);
    }
    if (filter.approval === "pending") where.push(PENDING_APPROVAL_SQL);
    const text = filter.text?.trim();
    if (text) {
      for (const word of text.split(/\s+/u)) {
        const like = `%${word.replace(/[\\%_]/gu, (char) => `\\${char}`)}%`;
        where.push(
          "(title LIKE ? ESCAPE '\\' OR description LIKE ? ESCAPE '\\' OR acceptance_criteria LIKE ? ESCAPE '\\' OR '#' || slpc_work_items.id = ?)",
        );
        params.push(like, like, like, word.replace(/^#?/u, "#"));
      }
    }
    const clause = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";
    const total = requiredNumberColumn(
      databaseRow(this.#db.prepare(`SELECT COUNT(*) AS total FROM slpc_work_items ${clause}`).get(...params)) ?? {},
      "total",
    );
    const rows = this.#db
      .prepare(
        `SELECT ${ITEM_COLUMNS}, COALESCE(kids.child_total, 0) AS child_total, COALESCE(kids.child_done, 0) AS child_done
          FROM slpc_work_items ${CHILD_COUNTS} ${clause} ORDER BY slpc_work_items.created_at DESC, slpc_work_items.id DESC LIMIT ? OFFSET ?`,
      )
      .all(...params, SLPC_PAGE_SIZE, (page - 1) * SLPC_PAGE_SIZE);
    return {
      items: databaseRows(rows).map((row) => {
        const item = itemFromRow(row);
        return {
          ...item,
          childTotal: requiredNumberColumn(row, "child_total"),
          childDone: requiredNumberColumn(row, "child_done"),
          allowedNextStates: allowedNextStates(item.type, item.state),
        };
      }),
      total,
      page,
    };
  }

  getItem(id: number): SlpcItemDetail | null {
    const row = databaseRow(this.#db.prepare(`SELECT ${ITEM_COLUMNS} FROM slpc_work_items WHERE id = ?`).get(id));
    if (!row) return null;
    const activity = databaseRows(
      this.#db
        .prepare(`SELECT ${ACTIVITY_COLUMNS} FROM slpc_work_item_activity WHERE work_item_id = ? ORDER BY id ASC`)
        .all(id),
    ).map(activityFromRow);
    const interventions = databaseRows(
      this.#db
        .prepare(`SELECT ${INTERVENTION_COLUMNS} FROM slpc_interventions WHERE work_item_id = ? ORDER BY id ASC`)
        .all(id),
    ).map(interventionFromRow);
    const children = databaseRows(
      this.#db
        .prepare(
          `SELECT ${ITEM_COLUMNS} FROM slpc_work_items WHERE parent_id = ? AND state <> 'Removed'
           ORDER BY created_at DESC, id DESC`,
        )
        .all(id),
    ).map(itemFromRow);
    const item = itemFromRow(row);
    return {
      item,
      activity,
      interventions,
      children,
      allowedNextStates: allowedNextStates(item.type, item.state),
    };
  }

  groupItems(channelId: string): SlpcWorkItem[] {
    return databaseRows(
      this.#db
        .prepare(
          `SELECT ${ITEM_COLUMNS} FROM slpc_work_items WHERE channel_id = ? AND state NOT IN ('Closed', 'Removed') AND NOT (${IS_DEFECT}) ORDER BY id ASC`,
        )
        .all(channelId),
    ).map(itemFromRow);
  }

  factoryItems(channelId: string): SlpcWorkItem[] {
    return databaseRows(
      this.#db
        .prepare(
          `SELECT ${ITEM_COLUMNS} FROM slpc_work_items WHERE channel_id = ? AND state <> 'Removed' ORDER BY id ASC`,
        )
        .all(channelId),
    ).map(itemFromRow);
  }

  factoryHistory(channelId: string): SlpcActivity[] {
    return databaseRows(
      this.#db
        .prepare(
          `SELECT ${ACTIVITY_COLUMNS} FROM slpc_work_item_activity
           WHERE work_item_id IN (SELECT id FROM slpc_work_items WHERE channel_id = ?)
           ORDER BY id ASC`,
        )
        .all(channelId),
    ).map(activityFromRow);
  }

  factoryActivity(channelId: string, limit: number, actor?: string): SlpcActivity[] {
    const byActor = actor === undefined ? "" : "AND actor = ?";
    return databaseRows(
      this.#db
        .prepare(
          `SELECT ${ACTIVITY_COLUMNS} FROM slpc_work_item_activity
           WHERE work_item_id IN (SELECT id FROM slpc_work_items WHERE channel_id = ? AND state <> 'Removed') ${byActor}
           ORDER BY id DESC LIMIT ?`,
        )
        .all(...(actor === undefined ? [channelId, limit] : [channelId, actor, limit])),
    ).map(activityFromRow);
  }

  groupChannelIds(): string[] {
    return databaseRows(
      this.#db
        .prepare("SELECT DISTINCT channel_id FROM slpc_work_items WHERE channel_id IS NOT NULL ORDER BY channel_id")
        .all(),
    ).map((row) => requiredStringColumn(row, "channel_id"));
  }

  pendingApprovalCount(): number {
    const row = databaseRow(
      this.#db.prepare(`SELECT COUNT(*) AS n FROM slpc_work_items WHERE ${PENDING_APPROVAL_SQL}`).get(),
    );
    return row ? requiredNumberColumn(row, "n") : 0;
  }

  childStates(id: number): SlpcState[] {
    return databaseRows(this.#db.prepare("SELECT state FROM slpc_work_items WHERE parent_id = ?").all(id)).map((row) =>
      checkedColumn(row, "state", SLPC_STATES),
    );
  }

  openChildren(id: number): number[] {
    return databaseRows(
      this.#db
        .prepare(
          `SELECT id FROM slpc_work_items WHERE parent_id = ? AND state NOT IN ('Closed', 'Removed') AND NOT (${IS_DEFECT}) ORDER BY id`,
        )
        .all(id),
    ).map((row) => requiredNumberColumn(row, "id"));
  }

  defectOf(id: number): SlpcWorkItem | null {
    const row = databaseRow(
      this.#db
        .prepare(
          `SELECT ${ITEM_COLUMNS} FROM slpc_work_items
           WHERE parent_id = ? AND state NOT IN ('Closed', 'Removed') AND ${IS_DEFECT} ORDER BY id DESC LIMIT 1`,
        )
        .get(id),
    );
    return row ? itemFromRow(row) : null;
  }

  qcDefects(channelId: string): SlpcWorkItem[] {
    return databaseRows(
      this.#db
        .prepare(`SELECT ${ITEM_COLUMNS} FROM slpc_work_items WHERE channel_id = ? AND ${IS_DEFECT} ORDER BY id ASC`)
        .all(channelId),
    ).map(itemFromRow);
  }

  retitleDefect(id: number, title: string, actor: string): SlpcWorkItem {
    const actorName = textLength(actor, "actor", 1, 255);
    return withTransaction(this.#db, () => {
      if (!this.isDefect(id)) {
        throw new SlpcStoreError("error.slpc.invalid", "Only a defect can be retitled this way.");
      }
      const current = this.#requireItem(id);
      const title2 = textLength(title, "title", 1, 200);
      if (title2 === current.title) return current;
      const at = this.#now();
      this.#db.prepare("UPDATE slpc_work_items SET title = ?, updated_at = ? WHERE id = ?").run(title2, at, id);
      this.#activity(id, actorName, "updated", at, "title");
      return this.#requireItem(id);
    });
  }

  isDefect(id: number): boolean {
    return (
      databaseRow(this.#db.prepare(`SELECT 1 AS found FROM slpc_work_items WHERE id = ? AND ${IS_DEFECT}`).get(id)) !==
      null
    );
  }

  resolvedActivityId(id: number): number | null {
    const row = databaseRow(
      this.#db
        .prepare(
          "SELECT id FROM slpc_work_item_activity WHERE work_item_id = ? AND new_state = 'Resolved' ORDER BY id DESC LIMIT 1",
        )
        .get(id),
    );
    return row ? requiredNumberColumn(row, "id") : null;
  }

  lastActivityDetail(id: number, prefix = ""): string | null {
    const row = databaseRow(
      this.#db
        .prepare(
          `SELECT detail FROM slpc_work_item_activity WHERE work_item_id = ? AND substr(detail, 1, length(?)) = ?
           ORDER BY id DESC LIMIT 1`,
        )
        .get(id, prefix, prefix),
    );
    return row ? requiredStringColumn(row, "detail") : null;
  }

  stateCounts(): Record<SlpcState, number> {
    const counts: Record<SlpcState, number> = {
      New: 0,
      Accepted: 0,
      Active: 0,
      Resolved: 0,
      Closed: 0,
      Blocked: 0,
      Removed: 0,
    };
    for (const row of databaseRows(
      this.#db.prepare("SELECT state, COUNT(*) AS n FROM slpc_work_items GROUP BY state").all(),
    )) {
      counts[checkedColumn(row, "state", SLPC_STATES)] = requiredNumberColumn(row, "n");
    }
    return counts;
  }

  leaders(): SlpcLeader[] {
    const since = new Date(Date.parse(this.#now()) - LEADER_DAYS * 86_400_000).toISOString();
    return databaseRows(
      this.#db
        .prepare(
          `SELECT assignee_agent_id, COUNT(*) AS n FROM slpc_work_items
           WHERE state = 'Closed' AND goal = 0 AND assignee_agent_id IS NOT NULL
             AND EXISTS (SELECT 1 FROM slpc_work_item_activity AS closed
               WHERE closed.work_item_id = slpc_work_items.id AND closed.new_state = 'Closed' AND closed.created_at >= ?)
           GROUP BY assignee_agent_id ORDER BY n DESC, assignee_agent_id LIMIT 3`,
        )
        .all(since),
    ).map((row) => ({
      agentId: requiredStringColumn(row, "assignee_agent_id"),
      done: requiredNumberColumn(row, "n"),
    }));
  }

  departmentCounts(): SlpcDepartmentCounts[] {
    const dayStart = new Date(Date.parse(this.#now()));
    dayStart.setHours(0, 0, 0, 0);
    const rows = databaseRows(
      this.#db
        .prepare(
          `SELECT channel_id, COUNT(*) AS total, SUM(state = 'Closed') AS done, SUM(state = 'Blocked') AS blocked,
             SUM(${PENDING_APPROVAL_SQL}) AS pending,
             SUM(state = 'Active') AS active,
             SUM(${PENDING_APPROVAL_SQL} OR state = 'Blocked') AS needs_you,
             SUM(state = 'Closed' AND EXISTS (SELECT 1 FROM slpc_work_item_activity AS closed
               WHERE closed.work_item_id = slpc_work_items.id AND closed.new_state = 'Closed' AND closed.created_at >= ?)) AS done_today,
             (SELECT COUNT(DISTINCT assignee_agent_id) FROM slpc_work_items AS busy
               WHERE busy.channel_id = slpc_work_items.channel_id AND busy.state = 'Active' AND busy.assignee_agent_id IS NOT NULL) AS busy_bots
           FROM slpc_work_items WHERE channel_id IS NOT NULL AND state <> 'Removed'
           GROUP BY channel_id ORDER BY channel_id`,
        )
        .all(dayStart.toISOString()),
    ).map((row) => ({
      channelId: requiredStringColumn(row, "channel_id"),
      total: requiredNumberColumn(row, "total"),
      done: requiredNumberColumn(row, "done"),
      blocked: requiredNumberColumn(row, "blocked"),
      pendingApproval: requiredNumberColumn(row, "pending"),
      active: requiredNumberColumn(row, "active"),
      needsYou: requiredNumberColumn(row, "needs_you"),
      doneToday: requiredNumberColumn(row, "done_today"),
      working: this.workingTitles(requiredStringColumn(row, "channel_id")),
      busyBots: requiredNumberColumn(row, "busy_bots"),
    }));
    return rows;
  }

  /** Titles of the Active items of one channel, most recent first. */
  private workingTitles(channelId: string): string[] {
    return databaseRows(
      this.#db
        .prepare(
          `SELECT title FROM slpc_work_items
           WHERE channel_id = ? AND state = 'Active' ORDER BY updated_at DESC LIMIT 3`,
        )
        .all(channelId),
    ).map((row) => requiredStringColumn(row, "title"));
  }

  roles(channelId: string): SlpcChannelRole[] {
    return databaseRows(
      this.#db
        .prepare(
          `SELECT agent_id, role FROM slpc_channel_roles AS r
           WHERE r.channel_id = ? AND EXISTS (
             SELECT 1 FROM projection_channels AS c, json_each(c.channel_json, '$.members') AS m
             WHERE c.channel_id = r.channel_id AND json_extract(m.value, '$.agentId') = r.agent_id)
           ORDER BY agent_id`,
        )
        .all(channelId),
    ).map((row) => ({
      agentId: requiredStringColumn(row, "agent_id"),
      role: checkedColumn(row, "role", SLPC_ROLES),
    }));
  }

  companyHolder(role: SlpcCompanyRole): string | null {
    const row = databaseRow(
      this.#db
        .prepare(
          `SELECT r.agent_id FROM slpc_channel_roles AS r
           JOIN projection_channels AS c ON c.channel_id = r.channel_id
           WHERE r.role = ?
             AND COALESCE(json_extract(c.channel_json, '$.archived'), 0) = 0
             AND EXISTS (SELECT 1 FROM json_each(c.channel_json, '$.members') AS m
               WHERE json_extract(m.value, '$.agentId') = r.agent_id)
           ORDER BY r.rowid LIMIT 1`,
        )
        .get(role),
    );
    return row ? requiredStringColumn(row, "agent_id") : null;
  }

  setRole(channelId: string, agentId: string, role: SlpcRole | null): SlpcChannelRole[] {
    const agent = textLength(agentId, "agentId", 1, 255);
    if (role !== null) requireEnum(role, SLPC_ROLES, "role");
    return withTransaction(this.#db, () => {
      this.#requireChannel(channelId);
      if (!this.#isMember(channelId, agent)) {
        throw new SlpcStoreError("error.slpc.invalid", "The agent is not a member of this group.");
      }
      if (role === null) {
        this.#db.prepare("DELETE FROM slpc_channel_roles WHERE channel_id = ? AND agent_id = ?").run(channelId, agent);
      } else {
        if (role === "supervisor" || role === "chief") this.#moveCompanyRole(channelId, agent, role);
        if (role === "lead" || role === "supervisor" || role === "chief") {
          this.#db
            .prepare("UPDATE slpc_channel_roles SET role = 'peer' WHERE channel_id = ? AND role = ? AND agent_id <> ?")
            .run(channelId, role, agent);
        }
        this.#setRoleRow(channelId, agent, role);
      }
      return this.roles(channelId);
    });
  }

  /** A project event (approved, pushed, conflict...) in the item's log. Written only by BrewBot's project code. */
  projectEvent(id: number, tag: SlpcProjectEventTag, text: string): void {
    this.#requireItem(id);
    const detail = Array.from(slpcProjectEventDetail(tag, text)).slice(0, 2000).join("");
    this.#activity(id, "BrewBot", "updated", this.#now(), detail);
  }

  note(id: number, actor: string, event: SlpcActivityEvent, detail: string): void {
    const actorName = textLength(actor, "actor", 1, 255);
    this.#requireItem(id);
    const text = Array.from(detail).slice(0, 2000).join("");
    const safe = parseSlpcProjectEventDetail(text) === null ? text : ` ${text}`;
    this.#activity(id, actorName, event, this.#now(), safe);
  }

  setDispatch(id: number, rootTaskId: string | null, taskOutcome: SlpcTaskOutcome | null): void {
    this.#db
      .prepare("UPDATE slpc_work_items SET root_task_id = ?, task_outcome = ? WHERE id = ?")
      .run(rootTaskId, taskOutcome, id);
  }

  setQcTask(id: number, qcTaskId: string | null): void {
    this.#db.prepare("UPDATE slpc_work_items SET qc_task_id = ? WHERE id = ?").run(qcTaskId, id);
  }

  remove(id: number): void {
    withTransaction(this.#db, () => {
      this.#requireItem(id);
      this.#db.prepare("DELETE FROM slpc_work_items WHERE id = ?").run(id);
    });
  }

  subtreeIds(id: number): number[] {
    return databaseRows(
      this.#db
        .prepare(
          `WITH RECURSIVE subtree(id) AS (
            SELECT id FROM slpc_work_items WHERE id = ?
            UNION SELECT w.id FROM slpc_work_items w JOIN subtree s ON w.parent_id = s.id
          ) SELECT id FROM subtree`,
        )
        .all(id),
    ).map((row) => requiredNumberColumn(row, "id"));
  }

  // ---- private ------------------------------------------------------------------------------

  #groupForChild(parentId: number | null, channelId: string | null): string | null {
    if (channelId !== null) textLength(channelId, "channelId", 1, 255);
    if (parentId === null) {
      if (channelId !== null) this.#requireChannel(channelId);
      return channelId;
    }
    const parentChannel = this.#requireItem(parentId).channelId;
    if (parentChannel !== null && channelId !== null && channelId !== parentChannel) {
      throw new SlpcStoreError("error.slpc.invalid", "A work item of another group cannot be the parent.");
    }
    return parentChannel ?? channelId;
  }

  #requireChannel(channelId: string): void {
    if (
      !databaseRow(this.#db.prepare("SELECT 1 AS found FROM projection_channels WHERE channel_id = ?").get(channelId))
    ) {
      throw new SlpcStoreError("error.slpc.invalid", "The group does not exist.");
    }
  }

  #moveCompanyRole(channelId: string, agentId: string, role: SlpcCompanyRole): void {
    const others = databaseRows(
      this.#db
        .prepare(
          `SELECT DISTINCT r.channel_id FROM slpc_channel_roles AS r
           JOIN projection_channels AS c ON c.channel_id = r.channel_id
           WHERE r.role = ? AND r.channel_id IS NOT ? AND r.agent_id IS NOT ?
             AND COALESCE(json_extract(c.channel_json, '$.archived'), 0) = 0
             AND EXISTS (SELECT 1 FROM json_each(c.channel_json, '$.members') AS m
               WHERE json_extract(m.value, '$.agentId') = r.agent_id)`,
        )
        .all(role, channelId, agentId),
    ).map((row) => requiredStringColumn(row, "channel_id"));
    for (const other of others) {
      if (!this.#isMember(other, agentId)) {
        throw new SlpcStoreError(
          "error.slpc.supervisor",
          "The new Supervisor or Chief of staff must be a member of every SLPC channel that has one.",
        );
      }
    }
    for (const other of others) {
      this.#db
        .prepare("UPDATE slpc_channel_roles SET role = 'peer' WHERE channel_id = ? AND role = ? AND agent_id <> ?")
        .run(other, role, agentId);
      this.#setRoleRow(other, agentId, role);
    }
  }

  #setRoleRow(channelId: string, agentId: string, role: SlpcRole): void {
    this.#db
      .prepare(
        `INSERT INTO slpc_channel_roles (channel_id, agent_id, role) VALUES (?, ?, ?)
         ON CONFLICT(channel_id, agent_id) DO UPDATE SET role = excluded.role`,
      )
      .run(channelId, agentId, role);
  }

  #isMember(channelId: string, agentId: string): boolean {
    return (
      databaseRow(
        this.#db
          .prepare(
            `SELECT 1 AS found FROM projection_channels AS c, json_each(c.channel_json, '$.members') AS m
             WHERE c.channel_id = ? AND json_extract(m.value, '$.agentId') = ? LIMIT 1`,
          )
          .get(channelId, agentId),
      ) !== null
    );
  }

  #clearApproval(current: SlpcWorkItem, actorName: string, at: string): void {
    if (current.approvedAt === null || current.goal) return;
    this.#db
      .prepare(
        "UPDATE slpc_work_items SET approved_at = NULL, approved_by = NULL, root_task_id = NULL, task_outcome = NULL WHERE id = ?",
      )
      .run(current.id);
    this.#activity(current.id, actorName, "updated", at, "approval cleared");
  }

  #requireItem(id: number): SlpcWorkItem {
    const row = databaseRow(this.#db.prepare(`SELECT ${ITEM_COLUMNS} FROM slpc_work_items WHERE id = ?`).get(id));
    if (!row) throw new SlpcStoreError("error.slpc.missing", `Work item ${id} does not exist.`);
    return itemFromRow(row);
  }

  #activity(
    workItemId: number,
    actor: string,
    event: SlpcActivityEvent,
    at: string,
    detail: string,
    oldState: SlpcState | null = null,
    newState: SlpcState | null = null,
  ): void {
    this.#db
      .prepare(
        `INSERT INTO slpc_work_item_activity (work_item_id, actor, event, old_state, new_state, detail, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(workItemId, actor, event, oldState, newState, detail, at);
  }

  #intervention(id: number): SlpcIntervention {
    const row = databaseRow(
      this.#db.prepare(`SELECT ${INTERVENTION_COLUMNS} FROM slpc_interventions WHERE id = ?`).get(id),
    );
    if (!row) throw new SlpcStoreError("error.slpc.missing", `Intervention ${id} does not exist.`);
    return interventionFromRow(row);
  }

  #intake(id: number): SlpcIntake {
    const row = databaseRow(
      this.#db
        .prepare("SELECT id, work_type, summary, lane, work_item_id, created_at FROM slpc_intakes WHERE id = ?")
        .get(id),
    );
    if (!row) throw new SlpcStoreError("error.slpc.missing", `Intake ${id} does not exist.`);
    return {
      id: requiredNumberColumn(row, "id"),
      workType: checkedColumn(row, "work_type", SLPC_TYPES),
      summary: requiredStringColumn(row, "summary"),
      lane: checkedColumn(row, "lane", SLPC_LANES),
      workItemId: optionalNumberColumn(row, "work_item_id"),
      createdAt: requiredStringColumn(row, "created_at"),
    };
  }

  #validate(type: SlpcType, values: EditableValues, selfId: number | null): EditableValues {
    const title = values.title.trim();
    const severity = values.severity;
    if (severity !== null) {
      requireEnum(severity, SLPC_SEVERITIES, "severity");
      if (type !== "Bug") throw new SlpcStoreError("error.slpc.invalid", "Only a Bug has a severity.");
    }
    requireEnum(values.priority, SLPC_PRIORITIES, "priority");
    if (values.parentId !== null) this.#checkParent(values.parentId, selfId);
    return {
      title: textLength(title, "title", 1, 200),
      description: textLength(values.description, "description", 0, 4000),
      acceptanceCriteria: textLength(values.acceptanceCriteria, "acceptanceCriteria", 0, 4000),
      priority: values.priority,
      severity,
      parentId: values.parentId,
      worktreePath: nullableText(values.worktreePath, "worktreePath", 1000),
      worktreeBranch: nullableText(values.worktreeBranch, "worktreeBranch", 255),
      specPath: nullableText(values.specPath, "specPath", 1000),
    };
  }

  #checkParent(parentId: number, selfId: number | null): void {
    this.#requireItem(parentId);
    // Walk up from the parent: an item may not become its own ancestor.
    let cursor: number | null = parentId;
    for (let depth = 0; cursor !== null && depth < 1000; depth += 1) {
      if (cursor === selfId) throw new SlpcStoreError("error.slpc.invalid", "A work item cannot be its own parent.");
      const row = databaseRow(this.#db.prepare("SELECT parent_id FROM slpc_work_items WHERE id = ?").get(cursor));
      cursor = row ? optionalNumberColumn(row, "parent_id") : null;
    }
  }
}

function applyPatch(current: EditableValues, patch: SlpcUpdatePatch): EditableValues {
  return {
    title: patch.title ?? current.title,
    description: patch.description ?? current.description,
    acceptanceCriteria: patch.acceptanceCriteria ?? current.acceptanceCriteria,
    priority: patch.priority ?? current.priority,
    severity: patch.severity === undefined ? current.severity : patch.severity,
    parentId: patch.parentId === undefined ? current.parentId : patch.parentId,
    worktreePath: patch.worktreePath === undefined ? current.worktreePath : patch.worktreePath,
    worktreeBranch: patch.worktreeBranch === undefined ? current.worktreeBranch : patch.worktreeBranch,
    specPath: patch.specPath === undefined ? current.specPath : patch.specPath,
  };
}

function editableValues(item: SlpcWorkItem): EditableValues {
  return {
    title: item.title,
    description: item.description,
    acceptanceCriteria: item.acceptanceCriteria,
    priority: item.priority,
    severity: item.severity,
    parentId: item.parentId,
    worktreePath: item.worktreePath,
    worktreeBranch: item.worktreeBranch,
    specPath: item.specPath,
  };
}

function textLength(value: string, field: string, min: number, max: number): string {
  const length = Array.from(value).length;
  if (length < min || length > max) {
    throw new SlpcStoreError("error.slpc.invalid", `${field} must be ${min} to ${max} characters.`);
  }
  return value;
}

function nullableText(value: string | null, field: string, max: number): string | null {
  return value === null ? null : textLength(value, field, 1, max);
}

function requireEnum<T extends string>(value: unknown, values: readonly T[], field: string): asserts value is T {
  if (!values.some((candidate) => candidate === value)) {
    throw new SlpcStoreError("error.slpc.invalid", `${field} is not one of the allowed values.`);
  }
}

function optionalChecked<T extends string>(row: DynamicRecord, key: string, values: readonly T[]): T | null {
  return optionalStringColumn(row, key) === null ? null : checkedColumn(row, key, values);
}

function itemFromRow(row: DynamicRecord): SlpcWorkItem {
  return {
    id: requiredNumberColumn(row, "id"),
    type: checkedColumn(row, "type", SLPC_TYPES),
    title: requiredStringColumn(row, "title"),
    description: requiredStringColumn(row, "description"),
    acceptanceCriteria: requiredStringColumn(row, "acceptance_criteria"),
    state: checkedColumn(row, "state", SLPC_STATES),
    priority: checkedColumn(row, "priority", SLPC_PRIORITIES),
    severity: optionalChecked(row, "severity", SLPC_SEVERITIES),
    parentId: optionalNumberColumn(row, "parent_id"),
    assigneeAgentId: optionalStringColumn(row, "assignee_agent_id"),
    assigneeLabel: optionalStringColumn(row, "assignee_label"),
    worktreePath: optionalStringColumn(row, "worktree_path"),
    worktreeBranch: optionalStringColumn(row, "worktree_branch"),
    specPath: optionalStringColumn(row, "spec_path"),
    channelId: optionalStringColumn(row, "channel_id"),
    rootTaskId: optionalStringColumn(row, "root_task_id"),
    approvedAt: optionalStringColumn(row, "approved_at"),
    approvedBy: optionalStringColumn(row, "approved_by"),
    goal: requiredNumberColumn(row, "goal") === 1,
    taskOutcome: optionalChecked(row, "task_outcome", SLPC_TASK_OUTCOMES),
    qcTaskId: optionalStringColumn(row, "qc_task_id"),
    createdAt: requiredStringColumn(row, "created_at"),
    updatedAt: requiredStringColumn(row, "updated_at"),
  };
}

function activityFromRow(row: DynamicRecord): SlpcActivity {
  return {
    id: requiredNumberColumn(row, "id"),
    workItemId: requiredNumberColumn(row, "work_item_id"),
    actor: requiredStringColumn(row, "actor"),
    event: checkedColumn(row, "event", SLPC_ACTIVITY_EVENTS),
    oldState: optionalChecked(row, "old_state", SLPC_STATES),
    newState: optionalChecked(row, "new_state", SLPC_STATES),
    detail: requiredStringColumn(row, "detail"),
    createdAt: requiredStringColumn(row, "created_at"),
  };
}

function interventionFromRow(row: DynamicRecord): SlpcIntervention {
  return {
    id: requiredNumberColumn(row, "id"),
    workItemId: optionalNumberColumn(row, "work_item_id"),
    type: checkedColumn(row, "type", SLPC_INTERVENTION_TYPES),
    source: checkedColumn(row, "source", SLPC_INTERVENTION_SOURCES),
    description: requiredStringColumn(row, "description"),
    impact: requiredStringColumn(row, "impact"),
    createdAt: requiredStringColumn(row, "created_at"),
  };
}
