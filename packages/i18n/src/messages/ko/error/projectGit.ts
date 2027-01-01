import type { PartialTranslation } from "../../../message";
import type { messages as source } from "../../en/error/projectGit";

export const messages = {
  "error.projectGit.notGit": "이 폴더는 Git 저장소가 아닙니다.",
  "error.projectGit.noFolder": "이 폴더는 프로젝트 폴더로 사용할 수 없습니다. 다른 폴더를 선택하세요.",
  "error.projectGit.branchMissing": "이 저장소에서 메인 브랜치를 찾을 수 없습니다.",
  "error.projectGit.worktreeFailed": "BrewBot이 작업 워크트리를 만들지 못했습니다.",
  "error.projectGit.dirty": "이 작업에 커밋되지 않은 변경 사항이 있습니다. 먼저 커밋하거나 버리세요.",
  "error.projectGit.staleApproval": "승인 후에 작업이 변경되었습니다. 다시 검토하세요.",
  "error.projectGit.conflict": "이 작업이 최신 메인 브랜치와 충돌합니다.",
  "error.projectGit.testFailed": "병합된 결과에서 테스트가 실패했습니다. 아무것도 푸시되지 않았습니다.",
  "error.projectGit.pushDenied": "원격 저장소가 푸시를 거부했습니다. Git 접근 권한을 확인하세요.",
  "error.projectGit.network": "Git 원격 저장소에 연결할 수 없습니다. 네트워크 연결을 확인하세요.",
  "error.projectGit.protectedBranch": "원격 저장소가 이 푸시로부터 메인 브랜치를 보호하고 있습니다.",
  "error.projectGit.timeout": "Git 단계가 너무 오래 걸려 중지되었습니다.",
  "error.projectGit.failed": "Git 단계가 실패했습니다.",
  "error.projectGit.mainCheckedOut":
    "메인 브랜치가 다른 폴더나 워크트리에 체크아웃되어 있어서, BrewBot이 여기서는 업데이트할 수 없습니다.",
  "error.projectGit.invalidName": "이 브랜치 또는 폴더 이름은 사용할 수 없습니다.",
  "error.projectGit.unmerged": "이 작업에는 아직 메인 브랜치에 없는 커밋이 있습니다.",
  "error.projectGit.nothingToLand": "이 작업에는 메인 브랜치에 병합할 커밋이 없습니다.",
  "error.projectGit.rootDirty":
    "메인 폴더에 변경 사항이나 끝나지 않은 병합이 있어서 BrewBot이 업데이트하지 않았습니다. 정리한 뒤 다시 시도하세요.",
  "error.projectGit.headMoved": "이 작업은 더 이상 자체 브랜치에 있지 않습니다. 작업을 다시 검토하세요.",
  "error.projectGit.worktreeLink":
    "작업 폴더가 자체 저장소에 연결되어 있지 않아서, BrewBot은 그 안에서 Git을 실행하지 않았습니다.",
  "error.projectGit.mergeInProgress":
    "이 작업에 메인 브랜치 병합이 끝나지 않았습니다. 충돌을 해결하고 먼저 커밋하세요.",
  "error.projectGit.conflictMarkers":
    "충돌한 파일 중 일부에 아직 충돌 표시가 남아 있습니다. 해결한 뒤 다시 커밋하세요.",
  "error.projectGit.testUnconfined":
    "이 컴퓨터에서는 테스트를 격리할 수 없어 프로젝트의 테스트 명령을 실행할 수 없으므로 반영할 수 없습니다. 아무것도 병합되거나 푸시되지 않았습니다.",
  "error.projectGit.gitTooOld":
    "이 저장소는 Git 필터나 병합 드라이버를 사용하는데, 이 Git 버전으로는 메인 브랜치를 안전하게 병합할 수 없습니다. 최신 Git을 설치하고 다시 시도하세요.",
  "error.projectGit.remoteAmbiguous":
    "이 저장소에는 원격 저장소가 둘 이상 있고, 메인 브랜치용으로 선택된 것이 없습니다. 먼저 하나를 선택하세요.",
} as const satisfies PartialTranslation<typeof source>;
