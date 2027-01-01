import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/slpcBoard";

export const messages = {
  "slpcBoard.review.formalReturns": "Возвращено только из-за формы: {count}× (без траты раунда)",
} as const satisfies PartialTranslation<typeof source>;
