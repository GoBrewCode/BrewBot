import type { PartialTranslation } from "../../../message";
import type { messages as source } from "../../en/error/mcp";

export const messages = {
  "error.mcp.publicAddressUnavailable": "L'indirizzo HTTPS pubblico non è pronto. Riprova tra un minuto.",
  "error.mcp.redirectByName": "Questo indirizzo non è raggiungibile tramite nome.",
  "error.mcp.redirectNotSignIn": "Questo indirizzo non rientra in un accesso.",
  "error.mcp.redirectRefused": "L’accesso è stato rifiutato. Torna a BrewBot e riprova.",
  "error.mcp.redirectNoSignIn": "Questo accesso non è più attivo. Torna su BrewBot e avvia di nuovo l'accesso.",
  "error.mcp.redirectNotWaiting":
    "BrewBot su questo computer non sta aspettando questo accesso. Se l'hai avviato nell'app web di BrewBot, nell'app per telefono o su un altro computer, copia l'indirizzo completo di questa pagina dalla barra degli indirizzi e incollalo lì, nella finestra di accesso. Se l'hai avviato su questo computer, torna su BrewBot e avvia di nuovo l'accesso.",
  "error.mcp.redirectSignedIn": "BrewBot ha effettuato l’accesso. Puoi chiudere questa finestra.",
  "error.mcp.redirectNotSaved": "L'accesso non è stato completato. Torna su BrewBot per vedere il motivo.",
  "error.mcp.signInFileUnreadable": "Impossibile leggere il file di accesso MCP.",
  "error.mcp.signInFileTooLarge": "Il file di accesso MCP è troppo voluminoso.",
  "error.mcp.unsupported": "Questo server non supporta i server MCP.",
  "error.mcp.signInOnHost": "L’accesso a un server MCP funziona solo in BrewBot sul computer host.",
  "error.mcp.signInPageOnServer":
    "Questa pagina di accesso si apre solo sul server. Chiedi a un proprietario o a un amministratore del server di accedere.",
  "error.mcp.signInPageOnServerSwitch":
    "Questa pagina di accesso si apre solo sul server. Passa a questo server, poi scegli di nuovo Accedi.",
  "error.mcp.signInAppUnsupported": "Questo server non supporta le app di accesso. Aggiorna BrewBot sull’host.",
  "error.mcp.redirectRelayed": "BrewBot ha inviato l’accesso al server. Puoi chiudere questa finestra.",
  "error.mcp.relayEnded": "Questo accesso si è concluso. Riavvialo.",
  "error.mcp.signInLinkNotReady": "La pagina di accesso non è ancora aperta. Riprova tra un momento.",
  "error.mcp.relayNoState":
    "La pagina di accesso del server non protegge il suo indirizzo di ritorno, quindi BrewBot non la apre su questo computer.",
  "error.mcp.relayAddressInvalid":
    "Questo non è l'indirizzo alla fine dell'accesso. Copia l'indirizzo completo dal browser.",
} as const satisfies PartialTranslation<typeof source>;
