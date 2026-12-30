import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/openfactory";

export const messages = {
  "openfactory.page.title": "โรงงานเอเจนต์",
  "openfactory.run.button": "ตรวจโฟลเดอร์",
  "openfactory.run.running": "กำลังตรวจ…",
  "openfactory.run.failed": "การตรวจ OpenFactory ล้มเหลว",
  "openfactory.empty.title": "ยังไม่มีการตรวจ",
  "openfactory.empty.hint": "เลือกโฟลเดอร์โปรเจกต์เพื่อดูว่าโฟลเดอร์นั้นผ่านเกณฑ์ทั้งเก้าของมาตรฐานโรงงานเอเจนต์แค่ไหน",
  "openfactory.summary.meets": "ผ่านมาตรฐาน",
  "openfactory.summary.gaps": "ยังมีช่องว่าง",
  "openfactory.summary.score": "ผ่าน {score} เกณฑ์",
  "openfactory.summary.tool": "ตรวจด้วย OpenFactory {tool}",
  "openfactory.table.criterion": "เกณฑ์",
  "openfactory.table.state": "สถานะ",
  "openfactory.table.evidence": "หลักฐาน",
  "openfactory.state.pass": "ผ่าน",
  "openfactory.state.fail": "ไม่ผ่าน",
  "openfactory.state.ask": "ต้องถาม",
  "openfactory.state.skip": "ข้าม",
  "openfactory.level.problem": "ปัญหา",
  "openfactory.level.missing": "ขาดหาย",
  "openfactory.level.ask": "ต้องถาม",
  "openfactory.level.warn": "คำเตือน",
  "openfactory.answered.prefix": "ตอบจากนอกที่เก็บ:",
  "openfactory.answered.on": "เมื่อ {on}",
  "openfactory.ask.explain":
    "„ต้องถาม” หมายถึงสิ่งนั้นอยู่นอกที่เก็บ เช่น ตารางงานในบัญชีของคนหรือเครื่องมือในบริการที่เชื่อมไว้ การตรวจจึงมองไม่เห็น",
  "openfactory.ask.answerHow": "ตอบในไฟล์ .openfactory.json ในโฟลเดอร์ พร้อมสิ่งที่ดูแลวันที่",
  "openfactory.ask.note": "ตอบใน .openfactory.json คำตอบหมดอายุใน 180 วัน",
  "openfactory.history.title": "การตรวจก่อนหน้า",
  "openfactory.history.rerun": "ตรวจอีกครั้ง",
} as const satisfies PartialTranslation<typeof source>;
