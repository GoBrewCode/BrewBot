import type { PartialTranslation } from "../../../message";
import type { messages as source } from "../../en/error/projectGit";

export const messages = {
  "error.projectGit.notGit": "このフォルダーは Git リポジトリではありません。",
  "error.projectGit.noFolder":
    "このフォルダーはプロジェクトのフォルダーとして使えません。別のフォルダーを選んでください。",
  "error.projectGit.branchMissing": "このリポジトリでメインブランチが見つかりませんでした。",
  "error.projectGit.worktreeFailed": "BrewBot はタスクのワークツリーを作成できませんでした。",
  "error.projectGit.dirty": "このタスクにはコミットされていない変更があります。先にコミットするか破棄してください。",
  "error.projectGit.staleApproval": "タスクは承認後に変更されました。もう一度確認してください。",
  "error.projectGit.conflict": "このタスクは最新のメインブランチと競合しています。",
  "error.projectGit.testFailed": "マージ後の結果でテストが失敗しました。何もプッシュされていません。",
  "error.projectGit.pushDenied": "リモートがプッシュを拒否しました。Git のアクセス権を確認してください。",
  "error.projectGit.network": "Git のリモートに接続できませんでした。ネットワーク接続を確認してください。",
  "error.projectGit.protectedBranch": "リモートがこのプッシュからメインブランチを保護しています。",
  "error.projectGit.timeout": "Git の手順が長すぎたため、停止しました。",
  "error.projectGit.failed": "Git の手順が失敗しました。",
  "error.projectGit.mainCheckedOut":
    "メインブランチがフォルダーまたはワークツリーでチェックアウトされているため、BrewBot はここでは更新できません。",
  "error.projectGit.invalidName": "このブランチ名またはフォルダー名は使えません。",
  "error.projectGit.unmerged": "このタスクには、まだメインブランチにないコミットがあります。",
  "error.projectGit.nothingToLand": "このタスクには、メインブランチにマージするコミットがありません。",
  "error.projectGit.rootDirty":
    "メインのフォルダーに変更または未完了のマージがあるため、BrewBot は更新しませんでした。整理してから再試行してください。",
  "error.projectGit.headMoved": "このタスクはもう自分のブランチにありません。タスクを再確認してください。",
  "error.projectGit.worktreeLink":
    "タスクのフォルダーは自身のリポジトリにリンクされていないため、BrewBot はそこで Git を実行しませんでした。",
  "error.projectGit.mergeInProgress":
    "このタスクにはメインブランチの未完了のマージがあります。先に競合を解決してコミットしてください。",
  "error.projectGit.conflictMarkers":
    "競合しているファイルの一部にまだ競合マーカーが残っています。解決してから再度コミットしてください。",
  "error.projectGit.testUnconfined":
    "このコンピューターではプロジェクトのテストコマンドを隔離して実行できないため、反映できません。何もマージもプッシュもされていません。",
  "error.projectGit.gitTooOld":
    "このリポジトリは Git フィルターまたはマージドライバーを使っているため、この Git のバージョンではメインブランチを安全にマージできません。新しい Git をインストールして再試行してください。",
  "error.projectGit.remoteAmbiguous":
    "このリポジトリにはリモートが複数ありますが、メインブランチ用に選ばれたものがありません。先に一つ選んでください。",
} as const satisfies PartialTranslation<typeof source>;
