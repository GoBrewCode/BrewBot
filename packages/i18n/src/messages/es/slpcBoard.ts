import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/slpcBoard";

export const messages = {
  "slpcBoard.review.formalReturns": "Devuelto solo por forma: {count}× (sin gastar ronda)",
  "slpcBoard.queue.title": "En cola ({count})",
  "slpcBoard.queue.limit": "{running} de {limit} bots en marcha",
  "slpcBoard.queue.noLimit": "Esta fábrica no tiene límite de ejecución",
  "slpcBoard.queue.reason.runningLimit": "En espera: la fábrica alcanzó su límite ({running} de {limit} en marcha)",
} as const satisfies PartialTranslation<typeof source>;
