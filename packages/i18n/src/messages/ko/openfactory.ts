import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/openfactory";

export const messages = {
  "openfactory.page.title": "에이전트 공장",
  "openfactory.run.button": "폴더 검사",
  "openfactory.run.running": "검사 중…",
  "openfactory.run.failed": "OpenFactory 검사에 실패했습니다.",
  "openfactory.empty.title": "아직 실행한 검사가 없습니다.",
  "openfactory.empty.hint": "프로젝트 폴더를 골라 에이전트 공장 표준의 9가지 기준을 얼마나 충족하는지 확인하세요.",
  "openfactory.summary.meets": "표준 충족",
  "openfactory.summary.gaps": "미충족 항목 있음",
  "openfactory.summary.score": "{score}개 기준 충족",
  "openfactory.summary.tool": "OpenFactory {tool} 로 검사",
  "openfactory.table.criterion": "기준",
  "openfactory.table.state": "상태",
  "openfactory.table.evidence": "근거",
  "openfactory.state.pass": "통과",
  "openfactory.state.fail": "실패",
  "openfactory.state.ask": "확인 필요",
  "openfactory.state.skip": "건너뜀",
  "openfactory.level.problem": "문제",
  "openfactory.level.missing": "없음",
  "openfactory.level.ask": "확인 필요",
  "openfactory.level.warn": "경고",
  "openfactory.answered.prefix": "저장소 밖에서 답변:",
  "openfactory.answered.on": "{on} 에",
  "openfactory.ask.explain":
    "„확인 필요”는 그것이 저장소 밖에 있다는 뜻입니다. 예를 들어 개인 계정의 일정이나 연결된 서비스의 도구라서 검사가 볼 수 없습니다.",
  "openfactory.ask.answerHow": "폴더 안의 .openfactory.json 파일에서 확인한 내용과 날짜와 함께 답합니다.",
  "openfactory.ask.note": ".openfactory.json 에 답변됨. 답변은 180일 후 만료됩니다.",
  "openfactory.history.title": "이전 검사",
  "openfactory.history.rerun": "다시 검사",
} as const satisfies PartialTranslation<typeof source>;
