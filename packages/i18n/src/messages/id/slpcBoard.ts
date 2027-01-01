import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/slpcBoard";

export const messages = {
  "slpcBoard.review.formalReturns": "Dikembalikan hanya karena bentuk: {count}× (tanpa memakai putaran)",
  "slpcBoard.queue.title": "Antrean tunggu ({count})",
  "slpcBoard.queue.limit": "{running} dari {limit} bot sedang berjalan",
  "slpcBoard.queue.noLimit": "Pabrik ini tidak punya batas jalan",
  "slpcBoard.queue.reason.runningLimit": "Menunggu: pabrik sudah mencapai batasnya ({running} dari {limit} berjalan)",
} as const satisfies PartialTranslation<typeof source>;
