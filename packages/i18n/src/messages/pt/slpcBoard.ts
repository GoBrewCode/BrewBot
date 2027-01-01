import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/slpcBoard";

export const messages = {
  "slpcBoard.review.formalReturns": "Devolvido apenas pela forma: {count}× (sem usar rodada)",
} as const satisfies PartialTranslation<typeof source>;
