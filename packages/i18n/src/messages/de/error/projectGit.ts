import type { PartialTranslation } from "../../../message";
import type { messages as source } from "../../en/error/projectGit";

export const messages = {
  "error.projectGit.notGit": "Dieser Ordner ist kein Git-Repository.",
  "error.projectGit.noFolder": "Dieser Ordner kann nicht als Projektordner genutzt werden. Wähle einen anderen Ordner.",
  "error.projectGit.branchMissing": "Der Hauptbranch wurde in diesem Repository nicht gefunden.",
  "error.projectGit.worktreeFailed": "BrewBot konnte den Worktree der Aufgabe nicht anlegen.",
  "error.projectGit.dirty": "Die Aufgabe hat nicht committete Änderungen. Committe oder verwirf sie zuerst.",
  "error.projectGit.staleApproval": "Die Aufgabe hat sich nach der Freigabe geändert. Prüfe sie erneut.",
  "error.projectGit.conflict": "Die Aufgabe steht im Konflikt mit dem neuesten Hauptbranch.",
  "error.projectGit.testFailed":
    "Die Tests sind mit dem zusammengeführten Ergebnis fehlgeschlagen. Nichts wurde gepusht.",
  "error.projectGit.pushDenied": "Das Remote hat den Push abgelehnt. Prüfe deinen Git-Zugriff.",
  "error.projectGit.network": "Das Git-Remote ist nicht erreichbar. Prüfe deine Netzwerkverbindung.",
  "error.projectGit.protectedBranch": "Das Remote schützt den Hauptbranch vor diesem Push.",
  "error.projectGit.timeout": "Ein Git-Schritt lief zu lange und wurde gestoppt.",
  "error.projectGit.failed": "Ein Git-Schritt ist fehlgeschlagen.",
  "error.projectGit.mainCheckedOut":
    "Der Hauptbranch ist in einem Ordner oder Worktree ausgecheckt, deshalb kann BrewBot ihn hier nicht aktualisieren.",
  "error.projectGit.invalidName": "Dieser Branch- oder Ordnername ist nicht erlaubt.",
  "error.projectGit.unmerged": "Die Aufgabe hat Commits, die noch nicht im Hauptbranch sind.",
  "error.projectGit.nothingToLand":
    "Die Aufgabe hat keine Commits, die in den Hauptbranch zusammengeführt werden können.",
  "error.projectGit.rootDirty":
    "Der Hauptordner hat Änderungen oder eine unvollständige Zusammenführung, deshalb hat BrewBot ihn nicht aktualisiert. Räume ihn auf und versuche es erneut.",
  "error.projectGit.headMoved": "Die Aufgabe liegt nicht mehr auf ihrem eigenen Branch. Prüfe die Aufgabe erneut.",
  "error.projectGit.worktreeLink":
    "Der Ordner der Aufgabe ist nicht mit seinem eigenen Repository verknüpft. Deshalb hat BrewBot dort kein Git ausgeführt.",
  "error.projectGit.mergeInProgress":
    "Die Aufgabe hat eine unvollständige Zusammenführung des Hauptbranchs. Löse zuerst die Konflikte und committe.",
  "error.projectGit.conflictMarkers":
    "Einige Dateien mit Konflikten enthalten noch Konfliktmarkierungen. Löse sie und committe erneut.",
  "error.projectGit.testUnconfined":
    "Das Landen kann den Testbefehl des Projekts auf diesem Computer nicht ausführen, weil der Test hier nicht eingeschränkt werden kann. Nichts wurde zusammengeführt oder hochgeladen.",
  "error.projectGit.gitTooOld":
    "Diese Git-Version kann den Hauptbranch nicht sicher zusammenführen, weil dieses Repository Git-Filter oder Merge-Treiber nutzt. Installiere eine neuere Git-Version und versuche es erneut.",
  "error.projectGit.remoteAmbiguous":
    "Dieses Repository hat mehr als ein Remote, und keines ist für den Hauptbranch gewählt. Wähle zuerst eines aus.",
} as const satisfies PartialTranslation<typeof source>;
