import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/slpcBoard";

export const messages = {
  "slpcBoard.review.formalReturns": "Alleen vanwege de vorm teruggestuurd: {count}× (geen ronde verbruikt)",
  "slpcBoard.queue.title": "In de wachtrij ({count})",
  "slpcBoard.queue.limit": "{running} van {limit} bots draaien",
  "slpcBoard.queue.noLimit": "Deze fabriek heeft geen draailimiet",
  "slpcBoard.queue.reason.runningLimit": "Wacht: de fabriek zit aan zijn limiet ({running} van {limit} draaien)",
} as const satisfies PartialTranslation<typeof source>;
