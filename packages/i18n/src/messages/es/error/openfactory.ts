import type { PartialTranslation } from "../../../message";
import type { messages as source } from "../../en/error/openfactory";

export const messages = {
  "error.openfactory.folderMissing": "La carpeta que elegiste ya no existe. Elígela de nuevo.",
  "error.openfactory.nodeMissing":
    "La comprobación de OpenFactory necesita Node.js en este equipo y no se encontró ninguno.",
  "error.openfactory.timeout": "La comprobación de OpenFactory tardó demasiado y se detuvo.",
  "error.openfactory.runFailed": "La comprobación de OpenFactory falló.",
  "error.openfactory.reportInvalid": "La comprobación de OpenFactory no dio un informe legible.",
} as const satisfies PartialTranslation<typeof source>;
