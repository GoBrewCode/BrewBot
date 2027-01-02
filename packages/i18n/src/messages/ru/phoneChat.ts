import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/phoneChat";

export const messages = {
  "phoneChat.unpaired.stale": "Отсканированный код больше недействителен. Отсканируйте новый код.",
  "phoneChat.chatEmpty": "Сообщений пока нет. Напишите первое.",
  "phoneChat.jumpToLatest": "К последнему сообщению",
  "phoneChat.pin.ios":
    "На iPhone: нажмите «Поделиться», затем «На экран „Домой“». На iPad: откройте меню Safari и выберите «На экран „Домой“».",
  "phoneChat.pin.android": "Откройте меню Chrome, выберите «Добавить на главный экран», затем «Установить».",
} as const satisfies PartialTranslation<typeof source>;
