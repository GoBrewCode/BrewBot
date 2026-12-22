import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/messaging";

export const messages = {
  "messaging.help.invalid_token": "Slack ไม่ยอมรับ BrewBot ในเวิร์กสเปซนี้แล้ว อาจมีการถอนการติดตั้ง เชื่อมต่อเวิร์กสเปซอีกครั้ง",
  "messaging.help.secret_storage_unavailable":
    "BrewBot ไม่สามารถอ่านโทเค็นที่บันทึกไว้ในคอมพิวเตอร์นี้ได้ ยกเลิกการเชื่อมต่อเวิร์กสเปซ แล้วเชื่อมต่ออีกครั้ง",
  "messaging.help.relay_unavailable":
    "BrewBot ไม่สามารถรับเหตุการณ์ของ Slack ในคอมพิวเตอร์นี้ได้ ลงชื่อเข้าใช้ ตั้งชื่อคอมพิวเตอร์นี้ในการตั้งค่าเซิร์ฟเวอร์ และเปิด BrewBot ไว้",
  "messaging.help.not_linked": "เวิร์กสเปซนี้ไม่ได้ลิงก์กับเซิร์ฟเวอร์นี้ เลือก “เชื่อมต่อใหม่” เพื่อลิงก์",
  "messaging.discordHelp.invalid_token":
    "Discord ไม่ยอมรับ BrewBot ในเซิร์ฟเวอร์ Discord นี้แล้ว อาจมีการนำออก เชื่อมต่อเซิร์ฟเวอร์ Discord อีกครั้ง",
  "messaging.discordHelp.secret_storage_unavailable":
    "BrewBot ไม่สามารถอ่านโทเค็นที่บันทึกไว้ในคอมพิวเตอร์นี้ได้ ยกเลิกการเชื่อมต่อเซิร์ฟเวอร์ Discord แล้วเชื่อมต่ออีกครั้ง",
  "messaging.discordHelp.relay_unavailable":
    "BrewBot ไม่สามารถรับเหตุการณ์ของ Discord ในคอมพิวเตอร์นี้ได้ ลงชื่อเข้าใช้ ตั้งชื่อคอมพิวเตอร์นี้ในการตั้งค่าเซิร์ฟเวอร์ และเปิด BrewBot ไว้",
  "messaging.discordHelp.not_linked": "เซิร์ฟเวอร์ Discord นี้ไม่ได้ลิงก์กับเซิร์ฟเวอร์ BrewBot นี้ เลือก “เชื่อมต่อใหม่” เพื่อลิงก์",
} as const satisfies PartialTranslation<typeof source>;
