import type { PartialTranslation } from "../../../message";
import type { messages as source } from "../../en/error/update";

export const messages = {
  "error.update.unsupported": "อัปเดตใช้ได้ในแอปเดสก์ท็อปที่ติดตั้งแล้ว",
  "error.update.notReady": "อัปเดตยังไม่พร้อมติดตั้ง",
  "error.update.restartFailed": "BrewBot ไม่สามารถรีสตาร์ตเพื่อติดตั้งอัปเดตได้",
  "error.update.downloadStalled": "การดาวน์โหลดอัปเดตหยุดตอบสนอง ลองอีกครั้ง",
  "error.update.downloadStopped": "การดาวน์โหลดอัปเดตหยุดลง ตรวจสอบการเชื่อมต่ออินเทอร์เน็ต แล้วลองอีกครั้ง",
  "error.update.installFailed": "ติดตั้งอัปเดตไม่สำเร็จ ปิดแล้วเปิด BrewBot ใหม่ แล้วลองอีกครั้ง",
  "error.update.notInstalled": "การรีสตาร์ตครั้งล่าสุดไม่ได้ติดตั้งอัปเดต รีสตาร์ตเพื่อลองอีกครั้ง",
  "error.update.notInstalledAgain": "อัปเดตไม่ได้ติดตั้งอีกครั้ง รีสตาร์ตเพื่อเปิดหน้าดาวน์โหลด แล้วติดตั้ง BrewBot จากหน้านั้น",
  "error.update.needsAdministrator":
    "BrewBot ติดตั้งอัปเดตเองไม่ได้ เพราะ macOS ขอรหัสผ่านผู้ดูแลระบบเพื่อแทนที่ BrewBot คลิก รีสตาร์ต บนคอมพิวเตอร์เครื่องนี้ แล้วใส่รหัสผ่าน",
  "error.update.downloadFailed": "ดาวน์โหลดอัปเดตไม่สำเร็จ ลองอีกครั้ง",
  "error.update.signatureNotConfirmed":
    "BrewBot ไม่สามารถยืนยันอัปเดตได้ ลองอีกครั้ง หากยังเกิดข้อผิดพลาดนี้ ให้ดาวน์โหลด BrewBot จาก github.com/GoBrewCode/BrewBot/releases",
  "error.update.macSignatureRejected":
    "macOS ตรวจสอบลายเซ็นของการอัปเดตไม่ได้ ดาวน์โหลด BrewBot จาก github.com/GoBrewCode/BrewBot/releases แล้วติดตั้งด้วยตนเอง",
  "error.update.checkFailed": "ตรวจหาอัปเดตไม่สำเร็จ ลองอีกครั้ง",
  "error.update.checkStalled": "การตรวจหาอัปเดตหยุดตอบสนอง ลองอีกครั้ง",
  "error.update.checkOffline": "ไม่สามารถเชื่อมต่อบริการอัปเดตได้ ตรวจสอบการเชื่อมต่ออินเทอร์เน็ต แล้วลองอีกครั้ง",
  "error.update.checkUnavailable": "บริการอัปเดตไม่ตอบกลับ BrewBot จะลองอีกครั้งเองในอีกไม่กี่นาที",
  "error.update.checkNoRelease": "ไม่พบอัปเดตที่เผยแพร่สำหรับแพลตฟอร์มนี้ BrewBot จะลองอีกครั้งเองในอีกไม่กี่นาที",
  "error.update.managedByNix": "Nix เป็นผู้ติดตั้งอัปเดตสำหรับ BrewBot ชุดนี้ อัปเดตด้วย Nix",
  "error.update.managedByHost": "โฮสต์เป็นผู้ติดตั้งอัปเดตบน Mac เครื่องนี้ อัปเดตจะพร้อมอยู่จนกว่าการบำรุงรักษาของโฮสต์จะทำงาน",
  "error.update.siblingSession":
    "ยังมีเซสชัน BrewBot อื่นทำงานอยู่จากแอปพลิเคชันนี้ หยุด BrewBot ในบัญชีผู้ใช้ macOS อื่นทั้งหมดก่อน แล้วติดตั้งอัปเดตอีกครั้ง",
  "error.update.siblingSessionSameAccount": "ยังมีโปรเซส BrewBot อื่นทำงานอยู่ในบัญชีผู้ใช้นี้ ปิดโปรเซสนั้น แล้วติดตั้งอัปเดตอีกครั้ง",
  "error.update.siblingCheckFailed": "ไม่สามารถตรวจสอบเซสชัน BrewBot อื่นได้ ลองอีกครั้งก่อนติดตั้ง",
  "error.update.readOnlyLocation":
    "BrewBot ไม่สามารถติดตั้งอัปเดตจากตำแหน่งนี้ได้ ปิด BrewBot ใน Finder ให้ลาก BrewBot ไปไว้ในโฟลเดอร์ Applications (หากอยู่ในนั้นแล้ว ให้ลากออกแล้วลากกลับเข้าไป) จากนั้นเปิด BrewBot แล้วติดตั้งอัปเดตอีกครั้ง",
  "error.update.appImageMissing":
    "BrewBot ไม่สามารถติดตั้งอัปเดตได้เพราะไฟล์ AppImage ถูกย้าย เปลี่ยนชื่อ หรือแทนที่ ปิด BrewBot แล้วเปิดไฟล์ AppImage อีกครั้ง",
  "error.update.appImageReadOnly":
    "BrewBot ไม่สามารถติดตั้งอัปเดตในโฟลเดอร์ของไฟล์ AppImage ได้ ปิด BrewBot ย้ายไฟล์ AppImage ไปไว้ในโฟลเดอร์ภายในโฟลเดอร์หลักของคุณ แล้วเปิดไฟล์และติดตั้งอัปเดตอีกครั้ง",
  "error.update.remoteDisabled": "อัปเดตจากผู้ดูแลเซิร์ฟเวอร์ถูกปิดอยู่บนคอมพิวเตอร์เครื่องนี้",
  "error.update.restartStarted": "BrewBot กำลังรีสตาร์ตเพื่อติดตั้งอัปเดตอยู่แล้ว",
  "error.update.alreadyRestarting": "BrewBot กำลังรีสตาร์ตอยู่แล้ว",
} as const satisfies PartialTranslation<typeof source>;
