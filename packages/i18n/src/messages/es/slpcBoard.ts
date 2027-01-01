import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/slpcBoard";

export const messages = {
  "slpcBoard.review.formalReturns": "Devuelto solo por forma: {count}× (sin gastar ronda)",
} as const satisfies PartialTranslation<typeof source>;
