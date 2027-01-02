import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/phoneChat";

export const messages = {
  "phoneChat.unpaired.stale": "El código escaneado ya no es válido. Escanea el código nuevo.",
  "phoneChat.chatEmpty": "Aún no hay mensajes. Escribe el primero.",
  "phoneChat.jumpToLatest": "Ir al último mensaje",
  "phoneChat.pin.ios":
    "En iPhone: toca Compartir y luego Añadir a inicio. En iPad: abre el menú de Safari y elige Añadir a inicio.",
  "phoneChat.pin.android": "Abre el menú de Chrome, luego Añadir a pantalla de inicio y después Instalar.",
} as const satisfies PartialTranslation<typeof source>;
