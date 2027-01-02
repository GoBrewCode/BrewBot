import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/phoneChat";

export const messages = {
  "phoneChat.unpaired.stale": "Zeskanowany kod jest już nieważny. Zeskanuj nowy kod.",
  "phoneChat.chatEmpty": "Nie ma jeszcze wiadomości. Napisz pierwszą.",
  "phoneChat.jumpToLatest": "Do najnowszej wiadomości",
  "phoneChat.pin.ios":
    "Na iPhone: dotknij Udostępnij, a potem Dodaj do ekranu głównego. Na iPad: otwórz menu Safari i wybierz Dodaj do ekranu głównego.",
  "phoneChat.pin.android": "Otwórz menu Chrome, wybierz Dodaj do ekranu głównego, a potem Zainstaluj.",
} as const satisfies PartialTranslation<typeof source>;
