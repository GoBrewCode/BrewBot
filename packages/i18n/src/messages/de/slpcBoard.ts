import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/slpcBoard";

export const messages = {
  "slpcBoard.review.formalReturns": "Nur wegen der Form zurückgeschickt: {count}× (keine Runde verbraucht)",
} as const satisfies PartialTranslation<typeof source>;
