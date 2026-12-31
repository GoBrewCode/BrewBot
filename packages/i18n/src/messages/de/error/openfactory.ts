import type { PartialTranslation } from "../../../message";
import type { messages as source } from "../../en/error/openfactory";

export const messages = {
  "error.openfactory.folderMissing": "Der ausgewählte Ordner existiert nicht mehr. Wähle ihn erneut.",
  "error.openfactory.nodeMissing":
    "Die OpenFactory-Prüfung benötigt Node.js auf diesem Computer, und es wurde keine gefunden.",
  "error.openfactory.timeout": "Die OpenFactory-Prüfung lief zu lange und wurde gestoppt.",
  "error.openfactory.runFailed": "Die OpenFactory-Prüfung ist fehlgeschlagen.",
  "error.openfactory.reportInvalid": "Die OpenFactory-Prüfung lieferte keinen lesbaren Bericht.",
} as const satisfies PartialTranslation<typeof source>;
