import type { PartialTranslation } from "../../../message";
import type { messages as source } from "../../en/status/host";

export const messages = {
  "status.host.registered": "Se registró este BrewBot para el acceso WebRTC.",
  "status.host.keyRotated": "Clave del servidor cambiada. Los dispositivos vinculados siguen vinculados.",
  "status.host.identityUpdated": "Identidad del servidor actualizada.",
  "status.host.starting": "Iniciando el host WebRTC…",
  "status.host.ready": "Este BrewBot está listo para conexiones WebRTC.",
  "status.host.readyEmailSubject": "Tu servidor de BrewBot está listo",
  "status.host.readyEmailTitle": "Tu servidor está listo",
  "status.host.readyEmailInstructions":
    "Inicia sesión en BrewBot con esta dirección de correo electrónico. Luego selecciona {name} en tu lista de servidores.",
  "status.host.readyEmailOpen": "Ir a BrewBot",
  "status.host.readyEmailHelp": "¿Necesitas ayuda? Responde a este correo.",
  "status.host.readyEmailFooter": "Recibes este correo porque pediste un servidor personalizado.",
  "status.host.signalLost": "Otros dispositivos no pueden llegar a este BrewBot ahora. Se vuelve a conectar.",
  "status.host.stopping": "Haciendo privado este BrewBot…",
  "status.host.private": "Este BrewBot es privado.",
  "status.host.removed": "Este BrewBot se quitó de tu cuenta. Publícalo de nuevo para compartirlo.",
} as const satisfies PartialTranslation<typeof source>;
