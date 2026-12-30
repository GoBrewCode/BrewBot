import type { PartialTranslation } from "../../../message";
import type { messages as source } from "../../en/error/openfactory";

export const messages = {
  "error.openfactory.folderMissing": "Le dossier choisi n'existe plus. Choisissez-le à nouveau.",
  "error.openfactory.nodeMissing":
    "La vérification OpenFactory a besoin de Node.js sur cet ordinateur, et aucun n'a été trouvé.",
  "error.openfactory.timeout": "La vérification OpenFactory a trop duré et a été arrêtée.",
  "error.openfactory.runFailed": "La vérification OpenFactory a échoué.",
  "error.openfactory.reportInvalid": "La vérification OpenFactory n'a fourni aucun rapport lisible.",
} as const satisfies PartialTranslation<typeof source>;
