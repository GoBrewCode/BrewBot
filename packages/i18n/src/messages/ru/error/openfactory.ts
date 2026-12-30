import type { PartialTranslation } from "../../../message";
import type { messages as source } from "../../en/error/openfactory";

export const messages = {
  "error.openfactory.folderMissing": "Выбранная папка больше не существует. Выберите её снова.",
  "error.openfactory.nodeMissing": "Проверке OpenFactory нужен Node.js на этом компьютере, но он не найден.",
  "error.openfactory.timeout": "Проверка OpenFactory шла слишком долго и была остановлена.",
  "error.openfactory.runFailed": "Проверка OpenFactory не удалась.",
  "error.openfactory.reportInvalid": "Проверка OpenFactory не вернула читаемый отчёт.",
} as const satisfies PartialTranslation<typeof source>;
