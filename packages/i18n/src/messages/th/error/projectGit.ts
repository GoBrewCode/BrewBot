import type { PartialTranslation } from "../../../message";
import type { messages as source } from "../../en/error/projectGit";

export const messages = {
  "error.projectGit.notGit": "โฟลเดอร์นี้ไม่ใช่ที่เก็บ git",
  "error.projectGit.noFolder": "ใช้โฟลเดอร์นี้เป็นโฟลเดอร์โปรเจกต์ไม่ได้ ให้เลือกโฟลเดอร์อื่น",
  "error.projectGit.branchMissing": "ไม่พบ main branch ในที่เก็บนี้",
  "error.projectGit.worktreeFailed": "BrewBot สร้าง worktree ของงานไม่ได้",
  "error.projectGit.dirty": "งานนี้มีการเปลี่ยนแปลงที่ยังไม่ได้คอมมิต ให้คอมมิตหรือยกเลิกก่อน",
  "error.projectGit.staleApproval": "งานเปลี่ยนไปหลังจากได้รับการอนุมัติ ให้ตรวจอีกครั้ง",
  "error.projectGit.conflict": "งานนี้ขัดแย้งกับ main branch ล่าสุด",
  "error.projectGit.testFailed": "การทดสอบล้มเหลวกับผลลัพธ์ที่รวมแล้ว ยังไม่ได้พุชอะไรเลย",
  "error.projectGit.pushDenied": "remote ปฏิเสธการพุช ให้ตรวจสิทธิ์การเข้าถึง git",
  "error.projectGit.network": "ติดต่อ git remote ไม่ได้ ให้ตรวจการเชื่อมต่ออินเทอร์เน็ต",
  "error.projectGit.protectedBranch": "remote ป้องกัน main branch จากการพุชนี้",
  "error.projectGit.timeout": "ขั้นตอน git ใช้เวลานานเกินไปและถูกหยุด",
  "error.projectGit.failed": "ขั้นตอน git ล้มเหลว",
  "error.projectGit.mainCheckedOut": "main branch ถูกเช็กเอาต์อยู่ในโฟลเดอร์หรือ worktree อื่น BrewBot จึงอัปเดตที่นี่ไม่ได้",
  "error.projectGit.invalidName": "ไม่อนุญาตให้ใช้ชื่อ branch หรือโฟลเดอร์นี้",
  "error.projectGit.unmerged": "งานนี้มีคอมมิตที่ยังไม่อยู่ใน main branch",
  "error.projectGit.nothingToLand": "งานนี้ไม่มีคอมมิตที่จะรวมเข้ากับ main branch",
  "error.projectGit.rootDirty": "โฟลเดอร์หลักมีการเปลี่ยนแปลงหรือการรวมที่ยังไม่เสร็จ BrewBot จึงไม่ได้อัปเดต ให้จัดการแล้วลองอีกครั้ง",
  "error.projectGit.headMoved": "งานนี้ไม่ได้อยู่บน branch ของตัวเองแล้ว ให้ตรวจงานอีกครั้ง",
  "error.projectGit.worktreeLink": "โฟลเดอร์ของงานไม่ได้เชื่อมกับที่เก็บของตัวเอง BrewBot จึงไม่ได้รัน git ในนั้น",
  "error.projectGit.mergeInProgress": "งานนี้มีการรวม main branch ที่ยังไม่เสร็จ ให้แก้ความขัดแย้งและคอมมิตก่อน",
  "error.projectGit.conflictMarkers": "ไฟล์ที่ขัดแย้งบางไฟล์ยังมีเครื่องหมายความขัดแย้งอยู่ ให้แก้ก่อนแล้วคอมมิตอีกครั้ง",
  "error.projectGit.testUnconfined":
    "การรวมไม่สามารถรันคำสั่งทดสอบของโปรเจกต์บนเครื่องนี้ได้ เพราะการทดสอบไม่สามารถจำกัดขอบเขตได้ที่นี่ ไม่มีการรวมหรือส่งอะไรเลย",
  "error.projectGit.gitTooOld":
    "เวอร์ชัน git นี้ไม่สามารถรวม main branch อย่างปลอดภัย เพราะที่เก็บนี้ใช้ git filter หรือ merge driver ให้ติดตั้ง git ที่ใหม่กว่าแล้วลองอีกครั้ง",
  "error.projectGit.remoteAmbiguous": "ที่เก็บนี้มี remote มากกว่าหนึ่งตัว และยังไม่ได้เลือกตัวสำหรับ main branch ให้เลือกก่อน",
} as const satisfies PartialTranslation<typeof source>;
