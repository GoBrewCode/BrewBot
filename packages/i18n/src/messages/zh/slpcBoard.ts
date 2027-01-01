import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/slpcBoard";

export const messages = {
  "slpcBoard.review.formalReturns": "仅因格式退回：{count} 次（不消耗轮次）",
  "slpcBoard.queue.title": "排队中 ({count})",
  "slpcBoard.queue.limit": "{limit} 个机器人中有 {running} 个在运行",
  "slpcBoard.queue.noLimit": "该工厂没有运行上限",
  "slpcBoard.queue.reason.runningLimit": "等待中：工厂已达上限（{running}/{limit} 个在运行）",
} as const satisfies PartialTranslation<typeof source>;
