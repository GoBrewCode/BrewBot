import type { PartialTranslation } from "../../../message";
import type { messages as source } from "../../en/error/openfactory";

export const messages = {
  "error.openfactory.folderMissing": "المجلد الذي اخترته لم يعد موجودًا. اختره مرة أخرى.",
  "error.openfactory.nodeMissing": "يحتاج فحص OpenFactory إلى Node.js على هذا الحاسوب، ولم يُعثر على أي نسخة.",
  "error.openfactory.timeout": "استغرقه فحص OpenFactory وقتًا طويلاً وتم إيقافه.",
  "error.openfactory.runFailed": "فشل فحص OpenFactory.",
  "error.openfactory.reportInvalid": "لم يقدّم فحص OpenFactory تقريرًا قابلًا للقراءة.",
} as const satisfies PartialTranslation<typeof source>;
