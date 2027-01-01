import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/slpcBoard";

export const messages = {
  "slpcBoard.review.formalReturns": "Yalnızca biçim nedeniyle geri gönderildi: {count}× (tur harcanmadı)",
} as const satisfies PartialTranslation<typeof source>;
