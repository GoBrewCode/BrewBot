import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/slpcBoard";

export const messages = {
  "slpcBoard.review.formalReturns": "Alleen vanwege de vorm teruggestuurd: {count}× (geen ronde verbruikt)",
} as const satisfies PartialTranslation<typeof source>;
