import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/slpcBoard";

export const messages = {
  "slpcBoard.review.formalReturns": "הוחזר בגלל הצורה בלבד: {count}× (ללא שימוש בסבב)",
  "slpcBoard.queue.title": "בתור ({count})",
  "slpcBoard.queue.limit": "{running} מתוך {limit} בוטים פועלים",
  "slpcBoard.queue.noLimit": "למפעל הזה אין הגבלת הפעלה",
  "slpcBoard.queue.reason.runningLimit": "ממתין: המפעל הגיע למגבלה ({running} מתוך {limit} פועלים)",
} as const satisfies PartialTranslation<typeof source>;
