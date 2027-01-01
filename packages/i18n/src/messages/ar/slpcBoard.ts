import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/slpcBoard";

export const messages = {
  "slpcBoard.review.formalReturns": "أُعيد إرساله بسبب الشكل فقط: {count}× (دون استهلاك جولة)",
  "slpcBoard.queue.title": "في الانتظار ({count})",
  "slpcBoard.queue.limit": "{running} من {limit} بوتات تعمل",
  "slpcBoard.queue.noLimit": "لا يوجد حد للتشغيل في هذا المصنع",
  "slpcBoard.queue.reason.runningLimit": "في الانتظار: المصنع بلغ حده ({running} من {limit} يعمل)",
} as const satisfies PartialTranslation<typeof source>;
