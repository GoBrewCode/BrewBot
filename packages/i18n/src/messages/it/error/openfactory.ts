import type { PartialTranslation } from "../../../message";
import type { messages as source } from "../../en/error/openfactory";

export const messages = {
  "error.openfactory.folderMissing": "La cartella scelta non esiste più. Scelgila di nuovo.",
  "error.openfactory.nodeMissing":
    "La verifica OpenFactory richiede Node.js su questo computer e non ne è stato trovato nessuno.",
  "error.openfactory.timeout": "La verifica OpenFactory è durata troppo ed è stata interrotta.",
  "error.openfactory.runFailed": "La verifica OpenFactory non è riuscita.",
  "error.openfactory.reportInvalid": "La verifica OpenFactory non ha fornito un report leggibile.",
} as const satisfies PartialTranslation<typeof source>;
