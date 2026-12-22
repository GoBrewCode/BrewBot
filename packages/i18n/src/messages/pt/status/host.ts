import type { PartialTranslation } from "../../../message";
import type { messages as source } from "../../en/status/host";

export const messages = {
  "status.host.registered": "Este BrewBot foi cadastrado para acesso via WebRTC.",
  "status.host.keyRotated": "Chave do servidor alterada. Os dispositivos pareados continuam pareados.",
  "status.host.identityUpdated": "A identidade do servidor foi atualizada.",
  "status.host.starting": "Iniciando o anfitrião WebRTC…",
  "status.host.ready": "Este BrewBot está preparado para conexões WebRTC.",
  "status.host.readyEmailSubject": "Seu servidor BrewBot está pronto",
  "status.host.readyEmailTitle": "Seu servidor está pronto",
  "status.host.readyEmailInstructions":
    "Entre no BrewBot com este endereço de e-mail. Depois, selecione {name} na lista de servidores.",
  "status.host.readyEmailOpen": "Acessar o BrewBot",
  "status.host.readyEmailHelp": "Precisa de ajuda? Responda a este e-mail.",
  "status.host.readyEmailFooter": "Você recebeu este e-mail porque solicitou um servidor personalizado.",
  "status.host.signalLost":
    "Outros dispositivos não conseguem acessar este BrewBot agora. Ele está se conectando novamente.",
  "status.host.stopping": "Deixando este BrewBot privado…",
  "status.host.private": "Este BrewBot está privado.",
  "status.host.removed": "Este BrewBot foi removido da sua conta. Publique-o novamente para compartilhá-lo.",
} as const satisfies PartialTranslation<typeof source>;
