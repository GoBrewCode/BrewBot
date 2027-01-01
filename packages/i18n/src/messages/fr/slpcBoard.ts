import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/slpcBoard";

export const messages = {
  "slpcBoard.review.formalReturns": "Renvoyé pour la forme uniquement : {count}× (aucun tour consommé)",
  "slpcBoard.queue.title": "En file d'attente ({count})",
  "slpcBoard.queue.limit": "{running} bots sur {limit} en cours",
  "slpcBoard.queue.noLimit": "Cette usine n'a pas de limite d'exécution",
  "slpcBoard.queue.reason.runningLimit": "En attente : l'usine a atteint sa limite ({running} sur {limit} en cours)",
} as const satisfies PartialTranslation<typeof source>;
