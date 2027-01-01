import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/slpcBoard";

export const messages = {
  "slpcBoard.review.formalReturns": "Rinviato solo per la forma: {count}× (nessun giro consumato)",
  "slpcBoard.queue.title": "In coda ({count})",
  "slpcBoard.queue.limit": "{running} bot su {limit} in esecuzione",
  "slpcBoard.queue.noLimit": "Questa fabbrica non ha un limite di esecuzione",
  "slpcBoard.queue.reason.runningLimit":
    "In attesa: la fabbrica ha raggiunto il limite ({running} su {limit} in esecuzione)",
} as const satisfies PartialTranslation<typeof source>;
