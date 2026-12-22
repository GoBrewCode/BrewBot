import type { DatabaseSync, SQLInputValue } from "node:sqlite";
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
  SLPC_TYPES,
  type SlpcActivity,
  type SlpcActivityEvent,
  type SlpcIntake,
  type SlpcIntervention,
  type SlpcInterventionSource,
  type SlpcInterventionType,
  type SlpcItemDetail,
  type SlpcItemFilter,
  type SlpcLane,
  type SlpcPage,
  type SlpcPriority,
  type SlpcRole,
  type SlpcRoom,
  type SlpcSeverity,
  type SlpcState,
  type SlpcType,
  type SlpcWorkItem,
} from "./slpc-schema";

export type SlpcStoreErrorCode = "error.slpc.invalid" | "error.slpc.missing" | "error.slpc.transition";

/** A refused write or read. `allowed` lists the moves that a transition may still take. */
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

/** Fields a person or agent sets when it creates an item. Missing fields take their defaults. */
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
}

/** Fields of an update. `undefined` keeps the current value; `null` clears a nullable field. */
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

/** Who holds an item: an agent of BrewBot, a name outside the app, or nobody (null). */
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
}

export interface SlpcIntakeResult {
  readonly intake: SlpcIntake;
  /** The work item that the intake created, or null when `createItem` was false. */
  readonly item: SlpcWorkItem | null;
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
  assignee_agent_id, assignee_label, worktree_path, worktree_branch, spec_path, created_at, updated_at`;
const ACTIVITY_COLUMNS = "id, work_item_id, actor, event, old_state, new_state, detail, created_at";
const INTERVENTION_COLUMNS = "id, work_item_id, type, source, description, impact, created_at";

const ROLE_TYPES: Readonly<Record<SlpcRole, readonly SlpcType[]>> = {
  supervisor: ["Epic"],
  lead: ["Feature", "User Story", "Technical Story"],
  peer: ["Task"],
  qc: ["Bug", "Testcase"],
};

/**
 * The SLPC board store. Every write runs in one transaction, so a failure part-way leaves no
 * partial rows. `actor` is the name written into activity (the agent or person that acted).
 */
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
            parent_id, worktree_path, worktree_branch, spec_path, created_at, updated_at)
           VALUES (?, ?, ?, ?, 'New', ?, ?, ?, ?, ?, ?, ?, ?)`,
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
      return this.#requireItem(id);
    });
  }

  /** Moves an item to `to` if the rules allow it. The same state is a no-op: nothing is written. */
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
      }
      return this.#intervention(Number(result.lastInsertRowid));
    });
  }

  /** Records an intake. With `createItem`, also creates the work item (New) and links it. */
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

  // ---- reads --------------------------------------------------------------------------------

  /** Epics that are not Removed, newest first, with their child counts (Removed children are not counted). */
  listRooms(): SlpcRoom[] {
    const epics = this.#db
      .prepare(
        `SELECT ${ITEM_COLUMNS} FROM slpc_work_items WHERE type = 'Epic' AND state <> 'Removed'
         ORDER BY created_at DESC, id DESC`,
      )
      .all();
    const counts = new Map<number, { total: number; closed: number }>();
    for (const row of databaseRows(
      this.#db
        .prepare(
          `SELECT parent_id, COUNT(*) AS total, SUM(CASE WHEN state = 'Closed' THEN 1 ELSE 0 END) AS closed
         FROM slpc_work_items WHERE parent_id IS NOT NULL AND state <> 'Removed' GROUP BY parent_id`,
        )
        .all(),
    )) {
      counts.set(requiredNumberColumn(row, "parent_id"), {
        total: requiredNumberColumn(row, "total"),
        closed: requiredNumberColumn(row, "closed"),
      });
    }
    return databaseRows(epics).map((row) => {
      const item = itemFromRow(row);
      const count = counts.get(item.id) ?? { total: 0, closed: 0 };
      return { item, total: count.total, closed: count.closed };
    });
  }

  /** Items that match `filter`, newest first, 50 per page (page starts at 1). Removed is hidden unless asked for. */
  listItems(filter: SlpcItemFilter = {}, page = 1): SlpcPage<SlpcWorkItem> {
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
    const text = filter.text?.trim();
    if (text) {
      where.push("title LIKE ? ESCAPE '\\'");
      params.push(`%${text.replace(/[\\%_]/gu, (char) => `\\${char}`)}%`);
    }
    const clause = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";
    const total = requiredNumberColumn(
      databaseRow(this.#db.prepare(`SELECT COUNT(*) AS total FROM slpc_work_items ${clause}`).get(...params)) ?? {},
      "total",
    );
    const rows = this.#db
      .prepare(
        `SELECT ${ITEM_COLUMNS} FROM slpc_work_items ${clause} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`,
      )
      .all(...params, SLPC_PAGE_SIZE, (page - 1) * SLPC_PAGE_SIZE);
    return { items: databaseRows(rows).map(itemFromRow), total, page };
  }

  /** One item with its activity (oldest first), interventions (oldest first) and child items. Null when missing. */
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

  /** Number of items in each state, Removed included. Every state is present, zero when empty. */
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

  // ---- private ------------------------------------------------------------------------------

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

  /** Checks and normalizes editable fields. `selfId` is the item being edited (null on create). */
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

/** Length in characters (code points), the same count SQLite uses for its CHECK constraints. */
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
