import type { PartialTranslation } from "../../../message";
import type { messages as source } from "../../en/error/openfactory";

export const messages = {
  "error.openfactory.folderMissing": "De gekozen map bestaat niet meer. Kies hem opnieuw.",
  "error.openfactory.nodeMissing":
    "De OpenFactory-controle heeft Node.js nodig op deze computer, en er is geen gevonden.",
  "error.openfactory.timeout": "De OpenFactory-controle duurde te lang en is gestopt.",
  "error.openfactory.runFailed": "De OpenFactory-controle is mislukt.",
  "error.openfactory.reportInvalid": "De OpenFactory-controle gaf geen leesbaar rapport.",
} as const satisfies PartialTranslation<typeof source>;
