import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/slpcBoard";

export const messages = {
  "slpcBoard.review.formalReturns": "형식만으로 반려: {count}회(라운드 소모 없음)",
  "slpcBoard.queue.title": "대기 중 ({count})",
  "slpcBoard.queue.limit": "{limit}개 중 {running}개 봇 실행 중",
  "slpcBoard.queue.noLimit": "이 팩토리에는 실행 한도가 없습니다",
  "slpcBoard.queue.reason.runningLimit": "대기 중: 팩토리가 한도에 도달했습니다 ({limit}개 중 {running}개 실행 중)",
} as const satisfies PartialTranslation<typeof source>;
