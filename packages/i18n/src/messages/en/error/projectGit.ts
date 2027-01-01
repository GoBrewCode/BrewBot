import { defineMessages } from "../../../message";

export const messages = defineMessages("error.projectGit", {
  "error.projectGit.notGit": "This folder is not a git repository.",
  "error.projectGit.noFolder": "This folder cannot be used as a project folder. Pick another folder.",
  "error.projectGit.branchMissing": "The main branch was not found in this repository.",
  "error.projectGit.worktreeFailed": "BrewBot could not create the task worktree.",
  "error.projectGit.dirty": "The task has uncommitted changes. Commit or discard them first.",
  "error.projectGit.staleApproval": "The task changed after it was approved. Review it again.",
  "error.projectGit.conflict": "The task conflicts with the latest main branch.",
  "error.projectGit.testFailed": "The tests failed on the merged result. Nothing was pushed.",
  "error.projectGit.pushDenied": "The remote refused the push. Check your git access.",
  "error.projectGit.network": "Could not reach the git remote. Check your network connection.",
  "error.projectGit.protectedBranch": "The remote protects the main branch from this push.",
  "error.projectGit.timeout": "A git step ran too long and was stopped.",
  "error.projectGit.failed": "A git step failed.",
  "error.projectGit.mainCheckedOut":
    "The main branch is checked out in a folder or worktree, so BrewBot cannot update it here.",
  "error.projectGit.invalidName": "This branch or folder name is not allowed.",
  "error.projectGit.unmerged": "The task has commits that are not in the main branch yet.",
  "error.projectGit.nothingToLand": "The task has no commits to merge into the main branch.",
  "error.projectGit.rootDirty":
    "The main folder has changes or an unfinished merge, so BrewBot did not update it. Clean it up and try again.",
  "error.projectGit.headMoved": "The task is no longer on its own branch. Review the task again.",
  "error.projectGit.worktreeLink":
    "The task folder is not linked to its own repository, so BrewBot did not run git in it.",
  "error.projectGit.mergeInProgress":
    "The task has an unfinished merge of the main branch. Resolve the conflicts and commit first.",
  "error.projectGit.conflictMarkers":
    "Some conflicted files still contain conflict markers. Resolve them, then commit again.",
  "error.projectGit.testUnconfined":
    "Landing cannot run the project's test command on this computer, because the test cannot be confined here. Nothing was merged or pushed.",
  "error.projectGit.gitTooOld":
    "This git version cannot merge the main branch safely while this repository runs git filters or merge drivers. Install a newer git and try again.",
  "error.projectGit.remoteAmbiguous":
    "This repository has more than one remote and none is chosen for the main branch. Pick one first.",
});
