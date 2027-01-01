import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/slpcBoard";

export const messages = {
  "slpcBoard.review.formalReturns": "Rinviato solo per la forma: {count}× (nessun giro consumato)",
} as const satisfies PartialTranslation<typeof source>;
