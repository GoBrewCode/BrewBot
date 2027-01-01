import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/slpcBoard";

export const messages = {
  "slpcBoard.review.formalReturns": "Nur wegen der Form zurückgeschickt: {count}× (keine Runde verbraucht)",
  "slpcBoard.queue.title": "Warteschlange ({count})",
  "slpcBoard.queue.limit": "{running} von {limit} Bots laufen",
  "slpcBoard.queue.noLimit": "Für diese Fabrik gibt es kein Lauflimit",
  "slpcBoard.queue.reason.runningLimit": "Wartet: Die Fabrik hat ihr Limit erreicht ({running} von {limit} laufen)",
} as const satisfies PartialTranslation<typeof source>;
