import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/phoneChat";

export const messages = {
  "phoneChat.unpaired.stale": "Il codice scansionato non è più valido. Scansiona il nuovo codice.",
  "phoneChat.chatEmpty": "Nessun messaggio per ora. Scrivi il primo.",
  "phoneChat.jumpToLatest": "Vai all'ultimo messaggio",
  "phoneChat.pin.ios":
    "Su iPhone: tocca Condividi, poi Aggiungi a Home. Su iPad: apri il menu di Safari, poi Aggiungi a Home.",
  "phoneChat.pin.android": "Apri il menu di Chrome, poi Aggiungi alla schermata Home, poi Installa.",
} as const satisfies PartialTranslation<typeof source>;
