import type { PartialTranslation } from "../../../message";
import type { messages as source } from "../../en/error/projectGit";

export const messages = {
  "error.projectGit.notGit": "此文件夹不是 Git 仓库。",
  "error.projectGit.noFolder": "此文件夹无法用作项目文件夹。请选择其他文件夹。",
  "error.projectGit.branchMissing": "在此仓库中找不到主分支。",
  "error.projectGit.worktreeFailed": "BrewBot 无法创建此任务的工作树。",
  "error.projectGit.dirty": "此任务有未提交的更改。请先提交或丢弃。",
  "error.projectGit.staleApproval": "此任务在获得批准后有了变化。请重新检查。",
  "error.projectGit.conflict": "此任务与最新的主分支冲突。",
  "error.projectGit.testFailed": "合并后的结果未通过测试。没有推送任何内容。",
  "error.projectGit.pushDenied": "远程仓库拒绝了推送。请检查你的 Git 访问权限。",
  "error.projectGit.network": "无法连接 Git 远程仓库。请检查网络连接。",
  "error.projectGit.protectedBranch": "远程仓库禁止此次推送到主分支。",
  "error.projectGit.timeout": "一个 Git 步骤运行时间过长，已被停止。",
  "error.projectGit.failed": "一个 Git 步骤失败了。",
  "error.projectGit.mainCheckedOut": "主分支已在其他文件夹或工作树中检出，因此 BrewBot 无法在此更新它。",
  "error.projectGit.invalidName": "不允许使用此分支名或文件夹名。",
  "error.projectGit.unmerged": "此任务有尚未进入主分支的提交。",
  "error.projectGit.nothingToLand": "此任务没有可合并到主分支的提交。",
  "error.projectGit.rootDirty": "主文件夹有更改或未完成的合并，因此 BrewBot 没有更新它。请清理后重试。",
  "error.projectGit.headMoved": "此任务已不在它自己的分支上。请重新检查该任务。",
  "error.projectGit.worktreeLink": "此任务文件夹未链接到它自己的仓库，因此 BrewBot 没有在其中运行 Git。",
  "error.projectGit.mergeInProgress": "此任务中有未完成的主分支合并。请先解决冲突并提交。",
  "error.projectGit.conflictMarkers": "部分冲突文件仍含有冲突标记。请先解决，再重新提交。",
  "error.projectGit.testUnconfined": "由于此电脑无法隔离测试进程，合并无法运行项目的测试命令。未合并或推送任何内容。",
  "error.projectGit.gitTooOld":
    "由于此仓库使用了 Git 过滤器或合并驱动程序，当前的 Git 版本无法安全地合并主分支。请安装较新的 Git 后重试。",
  "error.projectGit.remoteAmbiguous": "此仓库有多个远程仓库，且没有为主分支选定其中一个。请先选择。",
} as const satisfies PartialTranslation<typeof source>;
