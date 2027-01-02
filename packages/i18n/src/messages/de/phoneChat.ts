import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/phoneChat";

export const messages = {
  "phoneChat.unpaired.stale": "Der gescannte Code ist nicht mehr gültig. Scanne den neuen Code.",
  "phoneChat.chatEmpty": "Noch keine Nachrichten. Schreibe die erste.",
  "phoneChat.jumpToLatest": "Zur neuesten Nachricht",
  "phoneChat.pin.ios":
    "iPhone: Tippe auf Teilen und wähle „Zum Home-Bildschirm“. iPad: Wähle im Safari-Menü „Zum Home-Bildschirm“.",
  "phoneChat.pin.android": "Öffne in Chrome das Menü und wähle „Zum Startbildschirm hinzufügen“.",
} as const satisfies PartialTranslation<typeof source>;
