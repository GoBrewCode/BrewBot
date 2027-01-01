import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/slpcBoard";

export const messages = {
  "slpcBoard.review.formalReturns": "ส่งกลับเพราะรูปแบบเท่านั้น: {count}× (ไม่ใช้รอบ)",
} as const satisfies PartialTranslation<typeof source>;
