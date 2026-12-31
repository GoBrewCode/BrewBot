import type { PartialTranslation } from "../../../message";
import type { messages as source } from "../../en/error/openfactory";

export const messages = {
  "error.openfactory.folderMissing": "Folder yang kamu pilih sudah tidak ada. Pilih lagi.",
  "error.openfactory.nodeMissing":
    "Pemeriksaan OpenFactory membutuhkan Node.js di komputer ini, dan tidak ada yang ditemukan.",
  "error.openfactory.timeout": "Pemeriksaan OpenFactory berjalan terlalu lama dan dihentikan.",
  "error.openfactory.runFailed": "Pemeriksaan OpenFactory gagal.",
  "error.openfactory.reportInvalid": "Pemeriksaan OpenFactory tidak memberikan laporan yang bisa dibaca.",
} as const satisfies PartialTranslation<typeof source>;
