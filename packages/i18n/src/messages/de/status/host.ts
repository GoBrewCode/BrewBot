import type { PartialTranslation } from "../../../message";
import type { messages as source } from "../../en/status/host";

export const messages = {
  "status.host.registered": "Dieser BrewBot wurde für den WebRTC-Zugriff registriert.",
  "status.host.keyRotated": "Serverschlüssel geändert. Gekoppelte Geräte bleiben gekoppelt.",
  "status.host.identityUpdated": "Serveridentität aktualisiert.",
  "status.host.starting": "WebRTC-Host wird gestartet…",
  "status.host.ready": "Dieser BrewBot ist für WebRTC-Verbindungen bereit.",
  "status.host.readyEmailSubject": "Dein BrewBot-Server ist bereit",
  "status.host.readyEmailTitle": "Dein Server ist bereit",
  "status.host.readyEmailInstructions":
    "Melde dich mit dieser E-Mail-Adresse bei BrewBot an. Wähle dann {name} aus deiner Serverliste aus.",
  "status.host.readyEmailOpen": "Zu BrewBot",
  "status.host.readyEmailHelp": "Brauchst du Hilfe? Antworte auf diese E-Mail.",
  "status.host.readyEmailFooter":
    "Du erhältst diese E-Mail, weil du einen individuell konfigurierten Server bestellt hast.",
  "status.host.signalLost": "Andere Geräte erreichen diesen BrewBot gerade nicht. Er verbindet sich erneut.",
  "status.host.stopping": "Dieser BrewBot wird auf privat gesetzt…",
  "status.host.private": "Dieser BrewBot ist privat.",
  "status.host.removed": "Dieser BrewBot wurde aus deinem Konto entfernt. Veröffentliche ihn erneut, um ihn zu teilen.",
} as const satisfies PartialTranslation<typeof source>;
