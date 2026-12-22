import type { PartialTranslation } from "../../../message";
import type { messages as source } from "../../en/status/host";

export const messages = {
  "status.host.registered": "Questo BrewBot è stato registrato per l’accesso WebRTC.",
  "status.host.keyRotated": "Chiave del server cambiata. I dispositivi associati restano associati.",
  "status.host.identityUpdated": "L’identità del server è stata aggiornata.",
  "status.host.starting": "Avvio dell’host WebRTC…",
  "status.host.ready": "Questo BrewBot è pronto ad accettare connessioni WebRTC.",
  "status.host.readyEmailSubject": "Il tuo server BrewBot è pronto",
  "status.host.readyEmailTitle": "Il tuo server è pronto",
  "status.host.readyEmailInstructions":
    "Accedi a BrewBot con questo indirizzo email. Poi seleziona {name} dall’elenco dei tuoi server.",
  "status.host.readyEmailOpen": "Vai a BrewBot",
  "status.host.readyEmailHelp": "Ti serve aiuto? Rispondi a questa email.",
  "status.host.readyEmailFooter": "Hai ricevuto questa email perché hai ordinato un server personalizzato.",
  "status.host.signalLost": "Gli altri dispositivi non possono raggiungere questo BrewBot ora. Si ricollega.",
  "status.host.stopping": "Rendo privato questo BrewBot…",
  "status.host.private": "Questo BrewBot è riservato.",
  "status.host.removed": "Questo BrewBot è stato rimosso dal tuo account. Pubblicalo di nuovo per condividerlo.",
} as const satisfies PartialTranslation<typeof source>;
