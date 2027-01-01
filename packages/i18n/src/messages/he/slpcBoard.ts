import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/slpcBoard";

export const messages = {
  "slpcBoard.review.formalReturns": "הוחזר בגלל הצורה בלבד: {count}× (ללא שימוש בסבב)",
} as const satisfies PartialTranslation<typeof source>;
