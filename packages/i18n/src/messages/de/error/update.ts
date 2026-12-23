import type { PartialTranslation } from "../../../message";
import type { messages as source } from "../../en/error/update";

export const messages = {
  "error.update.unsupported": "Aktualisierungen sind in installierten Desktop-Versionen verfügbar.",
  "error.update.notReady": "Es ist keine Aktualisierung zur Installation bereit.",
  "error.update.restartFailed": "BrewBot konnte zur Installation der Aktualisierung nicht neu starten.",
  "error.update.downloadStalled": "Der Download der Aktualisierung reagiert nicht mehr. Versuche es erneut.",
  "error.update.downloadStopped":
    "Der Download der Aktualisierung wurde unterbrochen. Prüfe die Internetverbindung und versuche es dann erneut.",
  "error.update.installFailed":
    "Die Aktualisierung konnte nicht installiert werden. Beende und öffne BrewBot erneut und versuche es noch einmal.",
  "error.update.notInstalled":
    "Beim letzten Neustart wurde die Aktualisierung nicht installiert. Starte neu, um es noch einmal zu versuchen.",
  "error.update.notInstalledAgain":
    "Die Aktualisierung wurde wieder nicht installiert. Starte neu, um die Downloadseite zu öffnen, und installiere BrewBot von dort.",
  "error.update.needsAdministrator":
    "BrewBot konnte die Aktualisierung nicht selbst installieren, weil macOS ein Administratorpasswort verlangt, um BrewBot zu ersetzen. Klicke auf diesem Computer auf „Neu starten“ und gib dann das Passwort ein.",
  "error.update.downloadFailed": "Die Aktualisierung konnte nicht heruntergeladen werden. Versuche es erneut.",
  "error.update.signatureNotConfirmed":
    "BrewBot konnte die Aktualisierung nicht prüfen. Versuche es erneut. Wenn der Fehler bleibt, lade BrewBot von github.com/GoBrewCode/BrewBot/releases herunter.",
  "error.update.macSignatureRejected":
    "macOS konnte die Signatur des Updates nicht prüfen. Lade BrewBot von github.com/GoBrewCode/BrewBot/releases herunter und installiere es manuell.",
  "error.update.checkFailed": "Es konnte nicht nach Aktualisierungen gesucht werden. Versuche es erneut.",
  "error.update.checkStalled": "Die Suche nach Aktualisierungen reagiert nicht mehr. Versuche es erneut.",
  "error.update.checkOffline":
    "Der Aktualisierungsdienst konnte nicht erreicht werden. Prüfe deine Internetverbindung und versuche es erneut.",
  "error.update.checkUnavailable":
    "Der Aktualisierungsdienst hat nicht geantwortet. BrewBot versucht es in einigen Minuten automatisch erneut.",
  "error.update.checkNoRelease":
    "Für diese Plattform wurde keine veröffentlichte Aktualisierung gefunden. BrewBot versucht es in einigen Minuten automatisch erneut.",
  "error.update.managedByNix":
    "Nix installiert Aktualisierungen für diese Kopie von BrewBot. Aktualisiere sie mit Nix.",
  "error.update.managedByHost":
    "Aktualisierungen auf diesem Mac werden vom Host installiert. Die Aktualisierung bleibt bereit, bis die Host-Wartung ausgeführt wird.",
  "error.update.siblingSession":
    "Eine andere BrewBot-Sitzung läuft noch aus dieser Anwendung. Stoppe BrewBot zuerst in allen anderen macOS-Benutzerkonten und installiere die Aktualisierung erneut.",
  "error.update.siblingSessionSameAccount":
    "Ein anderer BrewBot-Prozess läuft noch in diesem Benutzerkonto. Beende ihn und installiere die Aktualisierung erneut.",
  "error.update.siblingCheckFailed":
    "Andere BrewBot-Sitzungen konnten nicht überprüft werden. Versuche es vor der Installation erneut.",
  "error.update.readOnlyLocation":
    "BrewBot kann von diesem Ort aus keine Aktualisierungen installieren. Beende BrewBot. Ziehe BrewBot im Finder in den Ordner „Programme“ (wenn es schon dort ist, ziehe es heraus und wieder hinein). Öffne BrewBot dann und installiere die Aktualisierung erneut.",
  "error.update.appImageMissing":
    "BrewBot kann das Update nicht installieren, weil seine AppImage-Datei verschoben, umbenannt oder ersetzt wurde. Beende BrewBot und öffne die AppImage-Datei dann erneut.",
  "error.update.appImageReadOnly":
    "BrewBot kann im Ordner seiner AppImage-Datei keine Updates installieren. Beende BrewBot, verschiebe die AppImage-Datei in einen Ordner in deinem Home-Ordner, öffne sie dann und installiere das Update erneut.",
  "error.update.remoteDisabled": "Aktualisierungen durch Serveradministratoren sind auf diesem Computer deaktiviert.",
  "error.update.restartStarted": "BrewBot startet bereits zur Installation der Aktualisierung neu.",
  "error.update.alreadyRestarting": "BrewBot startet bereits neu.",
} as const satisfies PartialTranslation<typeof source>;
