import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/slpcBoard";

export const messages = {
  "slpcBoard.review.formalReturns": "Odesłano tylko z powodu formy: {count}× (bez użycia rundy)",
  "slpcBoard.queue.title": "W kolejce ({count})",
  "slpcBoard.queue.limit": "{running} z {limit} botów działa",
  "slpcBoard.queue.noLimit": "Ta fabryka nie ma limitu działających botów",
  "slpcBoard.queue.reason.runningLimit": "Czeka: fabryka osiągnęła limit ({running} z {limit} działa)",
} as const satisfies PartialTranslation<typeof source>;
