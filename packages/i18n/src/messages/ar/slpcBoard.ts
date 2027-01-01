import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/slpcBoard";

export const messages = {
  "slpcBoard.review.formalReturns": "أُعيد إرساله بسبب الشكل فقط: {count}× (دون استهلاك جولة)",
} as const satisfies PartialTranslation<typeof source>;
