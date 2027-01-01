import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/slpcBoard";

export const messages = {
  "slpcBoard.review.formalReturns": "仅因格式退回：{count} 次（不消耗轮次）",
} as const satisfies PartialTranslation<typeof source>;
