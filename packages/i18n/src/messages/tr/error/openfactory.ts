import type { PartialTranslation } from "../../../message";
import type { messages as source } from "../../en/error/openfactory";

export const messages = {
  "error.openfactory.folderMissing": "Seçtiğin klasör artık yok. Tekrar seç.",
  "error.openfactory.nodeMissing": "OpenFactory denetimi bu bilgisayarda Node.js gerektirir ve hiçbiri bulunamadı.",
  "error.openfactory.timeout": "OpenFactory denetimi çok uzun sürdü ve durduruldu.",
  "error.openfactory.runFailed": "OpenFactory denetimi başarısız oldu.",
  "error.openfactory.reportInvalid": "OpenFactory denetimi okunabilir bir rapor vermedi.",
} as const satisfies PartialTranslation<typeof source>;
