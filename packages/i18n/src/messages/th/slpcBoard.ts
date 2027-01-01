import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/slpcBoard";

export const messages = {
  "slpcBoard.review.formalReturns": "ส่งกลับเพราะรูปแบบเท่านั้น: {count}× (ไม่ใช้รอบ)",
  "slpcBoard.queue.title": "รอคิว ({count})",
  "slpcBoard.queue.limit": "บอทที่ทำงานอยู่ {running} จาก {limit} ตัว",
  "slpcBoard.queue.noLimit": "โรงงานนี้ไม่มีขีดจำกัดการทำงานพร้อมกัน",
  "slpcBoard.queue.reason.runningLimit": "รอคิว: โรงงานถึงขีดจำกัดแล้ว ({running} จาก {limit} ตัวกำลังทำงาน)",
} as const satisfies PartialTranslation<typeof source>;
