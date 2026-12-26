import type { WorkflowRunStatus, WorkflowStepStatus } from "@brewbot/contracts/ipc";

export interface SlpcSeat {
  channelId: string;
  agentId: string;
}

export interface SlpcOrgStep {
  id: string;
  seat: SlpcSeat;
  status: WorkflowStepStatus | null;
  text: string;
}

export interface SlpcOrgWorkflow {
  id: string;
  title: string;
  seats: readonly SlpcSeat[];
  links: readonly { from: SlpcSeat; to: SlpcSeat }[];
  status: WorkflowRunStatus | null;
  task: string;
  steps: readonly SlpcOrgStep[];
}

export const seatKey = (seat: SlpcSeat) => `${seat.channelId}:${seat.agentId}`;
