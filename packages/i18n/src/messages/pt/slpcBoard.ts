import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/slpcBoard";

export const messages = {
  "slpcBoard.review.formalReturns": "Devolvido apenas pela forma: {count}× (sem usar rodada)",
  "slpcBoard.queue.title": "Na fila ({count})",
  "slpcBoard.queue.limit": "{running} de {limit} bots em execução",
  "slpcBoard.queue.noLimit": "Esta fábrica não tem limite de execução",
  "slpcBoard.queue.reason.runningLimit": "Aguardando: a fábrica atingiu o limite ({running} de {limit} em execução)",
} as const satisfies PartialTranslation<typeof source>;
