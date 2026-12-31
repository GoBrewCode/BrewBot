import type { PartialTranslation } from "../../../message";
import type { messages as source } from "../../en/error/openfactory";

export const messages = {
  "error.openfactory.folderMissing": "A pasta escolhida já não existe. Escolha-a novamente.",
  "error.openfactory.nodeMissing":
    "A verificação do OpenFactory precisa do Node.js neste computador e nenhum foi encontrado.",
  "error.openfactory.timeout": "A verificação do OpenFactory demorou demasiado e foi interrompida.",
  "error.openfactory.runFailed": "A verificação do OpenFactory falhou.",
  "error.openfactory.reportInvalid": "A verificação do OpenFactory não devolveu um relatório legível.",
} as const satisfies PartialTranslation<typeof source>;
