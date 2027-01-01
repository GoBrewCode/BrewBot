import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/slpcBoard";

export const messages = {
  "slpcBoard.review.formalReturns": "Yalnızca biçim nedeniyle geri gönderildi: {count}× (tur harcanmadı)",
  "slpcBoard.queue.title": "Sırada bekleyen ({count})",
  "slpcBoard.queue.limit": "{limit} botun {running} tanesi çalışıyor",
  "slpcBoard.queue.noLimit": "Bu fabrikanın çalışma sınırı yok",
  "slpcBoard.queue.reason.runningLimit": "Bekliyor: fabrika sınırına ulaştı ({limit} sınırdan {running} çalışıyor)",
} as const satisfies PartialTranslation<typeof source>;
