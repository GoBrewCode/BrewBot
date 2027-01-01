import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/slpcBoard";

export const messages = {
  "slpcBoard.review.formalReturns": "형식만으로 반려: {count}회(라운드 소모 없음)",
} as const satisfies PartialTranslation<typeof source>;
