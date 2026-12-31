import type { PartialTranslation } from "../../../message";
import type { messages as source } from "../../en/error/openfactory";

export const messages = {
  "error.openfactory.folderMissing": "התיקייה שבחרת כבר לא קיימת. בחר אותה שוב.",
  "error.openfactory.nodeMissing": "בדיקת OpenFactory צריכה Node.js במחשב הזה, ולא נמצאה אף גרסה.",
  "error.openfactory.timeout": "בדיקת OpenFactory רצה זמן רב מדי והופסקה.",
  "error.openfactory.runFailed": "בדיקת OpenFactory נכשלה.",
  "error.openfactory.reportInvalid": "בדיקת OpenFactory לא סיפקה דוח קריא.",
} as const satisfies PartialTranslation<typeof source>;
