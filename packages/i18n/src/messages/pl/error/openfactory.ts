import type { PartialTranslation } from "../../../message";
import type { messages as source } from "../../en/error/openfactory";

export const messages = {
  "error.openfactory.folderMissing": "Wybrany folder już nie istnieje. Wybierz go ponownie.",
  "error.openfactory.nodeMissing": "Sprawdzenie OpenFactory wymaga Node.js na tym komputerze, ale nie znaleziono go.",
  "error.openfactory.timeout": "Sprawdzenie OpenFactory trwało zbyt długo i zostało zatrzymane.",
  "error.openfactory.runFailed": "Sprawdzenie OpenFactory nie powiodło się.",
  "error.openfactory.reportInvalid": "Sprawdzenie OpenFactory nie zwróciło czytelnego raportu.",
} as const satisfies PartialTranslation<typeof source>;
