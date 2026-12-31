import type { PartialTranslation } from "../../../message";
import type { messages as source } from "../../en/error/openfactory";

export const messages = {
  "error.openfactory.folderMissing": "โฟลเดอร์ที่เลือกไม่มีอยู่แล้ว โปรดเลือกใหม่",
  "error.openfactory.nodeMissing": "การตรวจ OpenFactory ต้องมี Node.js บนคอมพิวเตอร์นี้ แต่ไม่พบ",
  "error.openfactory.timeout": "การตรวจ OpenFactory ใช้เวลานานเกินไปและถูกหยุด",
  "error.openfactory.runFailed": "การตรวจ OpenFactory ล้มเหลว",
  "error.openfactory.reportInvalid": "การตรวจ OpenFactory ไม่ได้ส่งรายงานที่อ่านได้กลับมา",
} as const satisfies PartialTranslation<typeof source>;
