// Lists and row types of the SLPC board. The wire types live in contracts (ipc-slpc-board.ts); this
// file re-exports them for the store, and keeps the backend-only constants. Keep the lists in step
// with migration 0088 (CHECK lists).

export {
  SLPC_ACTIVITY_EVENTS,
  SLPC_INTERVENTION_SOURCES,
  SLPC_INTERVENTION_TYPES,
  SLPC_LANES,
  SLPC_MAX_ROUNDS,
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
  type SlpcRequirement,
  type SlpcReview,
  type SlpcRole,
  type SlpcSeverity,
  type SlpcStage,
  type SlpcState,
  type SlpcTaskOutcome,
  type SlpcType,
  type SlpcVerdict,
  type SlpcWorkItem,
} from "@brewbot/contracts/ipc";

export const SLPC_PAGE_SIZE = 50;

export const SLPC_OFF_ERROR = "error.slpc.off" as const;
