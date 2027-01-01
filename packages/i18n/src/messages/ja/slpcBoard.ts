import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/slpcBoard";

export const messages = {
  "slpcBoard.review.formalReturns": "形式のみで差し戻し：{count}回（ラウンドは消費しない）",
  "slpcBoard.queue.title": "待機中 ({count})",
  "slpcBoard.queue.limit": "{limit} 台中 {running} 台が稼働中",
  "slpcBoard.queue.noLimit": "このファクトリーには実行上限がありません",
  "slpcBoard.queue.reason.runningLimit": "待機中: ファクトリーが上限に達しています（{limit} 台中 {running} 台稼働）",
} as const satisfies PartialTranslation<typeof source>;
