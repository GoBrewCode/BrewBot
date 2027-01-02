import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/phoneChat";

export const messages = {
  "phoneChat.unpaired.stale": "รหัสที่สแกนไม่มีผลแล้ว โปรดสแกนรหัสใหม่",
  "phoneChat.chatEmpty": "ยังไม่มีข้อความ พิมพ์ข้อความแรกได้เลย",
  "phoneChat.jumpToLatest": "ไปที่ข้อความล่าสุด",
  "phoneChat.pin.ios": "บน iPhone: แตปุ่มแชร์ แล้วเลือกเพิ่มลงหน้าจอหลัก บน iPad: เปิดเมนูของ Safari แล้วเลือกเพิ่มลงหน้าจอหลัก",
  "phoneChat.pin.android": "เปิดเมนูของ Chrome แล้วเลือกเพิ่มลงหน้าจอหลัก จากนั้นเลือกติดตั้ง",
} as const satisfies PartialTranslation<typeof source>;
