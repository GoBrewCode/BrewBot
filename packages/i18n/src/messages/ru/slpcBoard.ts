import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/slpcBoard";

export const messages = {
  "slpcBoard.review.formalReturns": "Возвращено только из-за формы: {count}× (без траты раунда)",
  "slpcBoard.queue.title": "В очереди ({count})",
  "slpcBoard.queue.limit": "Работают {running} из {limit} ботов",
  "slpcBoard.queue.noLimit": "Для этой фабрики нет ограничения на запуск",
  "slpcBoard.queue.reason.runningLimit": "Ждёт: фабрика достигла лимита ({running} из {limit} работают)",
} as const satisfies PartialTranslation<typeof source>;
