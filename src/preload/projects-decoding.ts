import {
  isProjectActivity,
  isProjectFileList,
  isProjectFileText,
  isProjectFolderChoice,
  isProjectOverviewList,
  isProjectReview,
  isProjectSummary,
  isProjectSummaryList,
  isProjectUnassignedWorkList,
  isProjectWorktreeSize,
  type ProjectFolderChoice,
} from "@brewbot/contracts/ipc";
import { guardedDecoder } from "@brewbot/contracts/ipc-decoding";

const decodeFolder = guardedDecoder(isProjectFolderChoice, "project folder response");

export const decodeProjectFolder = (value: unknown): ProjectFolderChoice => decodeFolder(value);
export const decodeProjectFolderOrNull = (value: unknown): ProjectFolderChoice | null =>
  value === null ? null : decodeFolder(value);
export const decodeProjectSummary = guardedDecoder(isProjectSummary, "project response");
export const decodeProjectSummaryList = guardedDecoder(isProjectSummaryList, "project list response");
export const decodeProjectUnassignedWorkList = guardedDecoder(
  isProjectUnassignedWorkList,
  "project unassigned work response",
);
export const decodeProjectOverviewList = guardedDecoder(isProjectOverviewList, "project overview response");
export const decodeProjectActivity = guardedDecoder(isProjectActivity, "project activity response");
export const decodeProjectReview = guardedDecoder(isProjectReview, "project review response");
export const decodeProjectFileList = guardedDecoder(isProjectFileList, "project file list response");
export const decodeProjectFileText = guardedDecoder(isProjectFileText, "project file response");
export const decodeProjectWorktreeSize = guardedDecoder(isProjectWorktreeSize, "project worktree size response");
