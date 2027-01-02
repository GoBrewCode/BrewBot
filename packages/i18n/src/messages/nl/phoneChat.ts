import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/phoneChat";

export const messages = {
  "phoneChat.unpaired.stale": "De gescande code is niet meer geldig. Scan de nieuwe code.",
  "phoneChat.chatEmpty": "Nog geen berichten. Schrijf de eerste.",
  "phoneChat.jumpToLatest": "Naar het laatste bericht",
  "phoneChat.pin.ios":
    "Op iPhone: tik op Deel en kies Zet op beginscherm. Op iPad: open het menu van Safari en kies Zet op beginscherm.",
  "phoneChat.pin.android": "Open het menu van Chrome, kies Toevoegen aan startscherm en dan Installeren.",
} as const satisfies PartialTranslation<typeof source>;
