import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/slpcBoard";

export const messages = {
  "slpcBoard.review.formalReturns": "Odesłano tylko z powodu formy: {count}× (bez użycia rundy)",
} as const satisfies PartialTranslation<typeof source>;
