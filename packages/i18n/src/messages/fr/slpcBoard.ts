import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/slpcBoard";

export const messages = {
  "slpcBoard.review.formalReturns": "Renvoyé pour la forme uniquement : {count}× (aucun tour consommé)",
} as const satisfies PartialTranslation<typeof source>;
