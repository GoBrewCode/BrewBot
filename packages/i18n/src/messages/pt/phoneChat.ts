import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/phoneChat";

export const messages = {
  "phoneChat.unpaired.stale": "O código escaneado não é mais válido. Escaneie o novo código.",
  "phoneChat.chatEmpty": "Ainda sem mensagens. Escreva a primeira.",
  "phoneChat.jumpToLatest": "Ir para a última mensagem",
  "phoneChat.pin.ios":
    "No iPhone: toque em Compartilhar e depois Adicionar à Tela de Início. No iPad: abra o menu do Safari e escolha Adicionar à Tela de Início.",
  "phoneChat.pin.android": "Abra o menu do Chrome, escolha Adicionar à tela inicial e depois Instalar.",
} as const satisfies PartialTranslation<typeof source>;
