import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/slpcBoard";

export const messages = {
  "slpcBoard.review.formalReturns": "形式のみで差し戻し：{count}回（ラウンドは消費しない）",
} as const satisfies PartialTranslation<typeof source>;
