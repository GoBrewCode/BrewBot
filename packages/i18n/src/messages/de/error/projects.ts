import type { PartialTranslation } from "../../../message";
import type { messages as source } from "../../en/error/projects";

export const messages = {
  "error.projects.tokenExpired": "Die Ordnerauswahl ist abgelaufen. Wähle den Ordner erneut.",
  "error.projects.notGit":
    "Dieser Ordner ist kein Git-Repository. Führe zuerst git init darin aus oder wähle einen anderen Ordner.",
  "error.projects.notRepoRoot":
    "Dieser Ordner liegt in einem Git-Repository. Stattdessen den Stammordner dieses Repositorys verwenden?",
  "error.projects.protectedFolder":
    "BrewBot kann diesen Ordner nicht als Projekt nutzen. Wähle einen Ordner innerhalb deiner Arbeitsordner.",
  "error.projects.nameInvalid": "Gib einen Projektnamen mit höchstens 80 Zeichen ein.",
  "error.projects.branchInvalid":
    "Der Name des Hauptbranchs ist ungültig oder der Branch existiert in diesem Repository nicht.",
  "error.projects.bareRepo":
    "Dieser Ordner gehört zu einem Bare-Repository, das keinen Arbeitsordner hat. Wähle einen Ordner mit ausgecheckter Kopie.",
  "error.projects.channelArchived":
    "Dieser Kanal ist archiviert. Stelle ihn wieder her, bevor du einen Ordner hinzufügst.",
  "error.projects.folderInOtherProject": "Dieser Ordner gehört bereits zu einem anderen Projekt.",
  "error.projects.leadNotMember": "Der Hauptbot muss auch einer der Bots des Projekts sein.",
  "error.projects.channelMissing": "Der gewählte Kanal existiert nicht mehr.",
  "error.projects.channelAlreadyProject": "Dieser Kanal hat bereits ein Projekt.",
  "error.projects.projectMissing": "Dieses Projekt existiert nicht mehr.",
  "error.projects.threadLimitInvalid": "Das Thread-Limit muss eine ganze Zahl von 1 bis 64 sein.",
  "error.projects.modelInvalid": "Der Modellname ist zu lang.",
  "error.projects.commandInvalid": "Der Testbefehl muss 1 bis 1000 Zeichen lang sein.",
  "error.projects.doneWhenInvalid": "Der Text für „Fertig, wenn“ muss 1 bis 4000 Zeichen lang sein.",
  "error.projects.reviewNoRun": "Diese Aufgabe hat noch keine Arbeitskopie, deshalb gibt es nichts zu prüfen.",
  "error.projects.reviewWorktreeMissing":
    "BrewBot kann die Arbeitskopie dieser Aufgabe nicht lesen. Sie wurde eventuell entfernt.",
  "error.projects.reviewItemMissing": "Diese Aufgabe gehört nicht zu diesem Projekt.",
  "error.projects.reviewDirty": "Die Arbeitskopie hat nicht committete Änderungen. Committe sie und prüfe dann erneut.",
  "error.projects.reviewMoved": "Die Arbeitskopie hat sich geändert, während BrewBot sie las. Prüfe erneut.",
  "error.projects.approveNotWaiting": "Diese Aufgabe wartet nicht auf deine Freigabe.",
  "error.projects.approveStale": "Die Aufgabe hat neue Commits, seit du sie geprüft hast. Prüfe sie erneut.",
  "error.projects.reasonInvalid": "Schreibe den Grund für die Rückgabe der Aufgabe, höchstens 2000 Zeichen.",
  "error.projects.rulesFull":
    "Die Projektregeln sind voll. Kürze die Regeln unter Regeln und schicke die Aufgabe dann erneut zurück.",
  "error.projects.worktreeBusy": "Die Aufgabe läuft noch. Warte, bis sie endet, bevor du ihre Arbeitskopie entfernst.",
  "error.projects.fileOutside": "Diese Datei liegt nicht in der Arbeitskopie der Aufgabe.",
  "error.projects.fileLink": "Diese Datei ist ein Link auf eine andere Datei. Öffne stattdessen diese Datei.",
  "error.projects.fileNotText": "BrewBot kann nur Textdateien bearbeiten. Öffne diese Datei in einer anderen App.",
  "error.projects.fileTooLarge": "Diese Datei ist zu groß, um sie hier zu bearbeiten. Öffne sie in einer anderen App.",
  "error.projects.fileChanged":
    "{path} hat sich geändert, nachdem du die Datei geöffnet hast. Dein Text bleibt hier erhalten. Kopiere ihn und öffne die Datei erneut.",
  "error.projects.fileNoChange": "Die Dateien haben keine Änderungen zum Speichern.",
  "error.projects.copyKept": "BrewBot hat die Arbeitskopie dieser Aufgabe behalten.",
  "error.projects.fileMissing": "Diese Datei existiert nicht mehr in der Arbeitskopie der Aufgabe.",
  "error.projects.planNotJson": "Die Antwort enthält kein JSON-Objekt.",
  "error.projects.planInvalidJson": "Der Hauptbot hat einen Plan geschickt, den BrewBot nicht als JSON lesen kann.",
  "error.projects.planNoTasks": "Das JSON enthält keine Liste mit Aufgaben.",
  "error.projects.planTaskCount": "Der Plan braucht 1 bis {max} Aufgaben.",
  "error.projects.planTaskNotObject": "Aufgabe {index} ist kein Objekt.",
  "error.projects.planListField": "Aufgabe {id}: {field} muss eine Liste sein.",
  "error.projects.planFieldInvalid": "Aufgabe {id}: {field} fehlt oder ist zu lang.",
  "error.projects.planAssignee": "Aufgabe {id} ist einem Agenten außerhalb des Kanals zugewiesen.",
  "error.projects.planDifficulty": "Aufgabe {id}: Die Schwierigkeit muss leicht, mittel oder schwer sein.",
  "error.projects.planPath": "Der Dateipfad {path} liegt nicht im Repository.",
  "error.projects.planDuplicateId": "Zwei Aufgaben haben dieselbe ID.",
  "error.projects.planUnknownDependency": "Aufgabe {id} hängt von der unbekannten Aufgabe {dependency} ab.",
  "error.projects.planSelfDependency": "Aufgabe {id} hängt von sich selbst ab.",
  "error.projects.planCycle": "Aufgabe {id} steht in einem Abhängigkeitszyklus.",
  "error.projects.reviewNotJson": "Die Antwort der Prüfung enthält kein JSON-Objekt.",
  "error.projects.reviewInvalid": "Die Antwort der Prüfung hat nicht die nötige Form: {field}.",
  "error.projects.runNoChange": "Der Zug hat nichts geändert, deshalb wurde nichts committet.",
  "error.projects.runTurnEnded": "Der Zug endete mit {outcome}.",
  "error.projects.runTestUnavailable":
    "Der Test kann mit gesperrtem Schreiben nicht laufen, deshalb wurde nichts geprüft.",
  "error.projects.runNoRounds": "Nach {rounds} sind keine Runden mehr übrig. {reason}",
  "error.projects.runReviewEnded": "Die Prüfung endete mit {outcome}.",
  "error.projects.reviewBySameBot":
    "Geprüft vom selben Bot, der die Änderung geschrieben hat. Kein anderer Bot ist in diesem Projekt.",
  "error.projects.runReady": "Bereit für Prüfung und Freigabe.",
  "error.projects.runStopped": "Von der Person gestoppt. Die Arbeitskopie bleibt erhalten.",
  "error.projects.runItemRemoved": "Die Aufgabe wurde entfernt. Die Arbeitskopie bleibt erhalten.",
  "error.projects.runBotLeft":
    "Diese Aufgabe braucht einen Agenten: Ihr Agent hat das Projekt verlassen. Die Arbeitskopie bleibt erhalten. Weise einen Agenten zu, um weiterzumachen.",
  "error.projects.runNotStarted": "Nicht gestartet: {reason}",
  "error.projects.runStarted": "Läuft in einem Thread (Modell: {source}).",
  "error.projects.runRound": "Runde {round} von {max}.",
  "error.projects.runReviewCannotStart": "Die Prüfung konnte nicht starten: {reason}",
  "error.projects.runCopyChanged":
    "Die Arbeitskopie hat sich während der Prüfung geändert. Schicke sie zurück oder prüfe erneut.",
  "error.projects.holdDependency": "Wartet, bis Aufgabe {task} fertig ist.",
  "error.projects.holdShares": "Wartet: teilt {path} mit Aufgabe {task}.",
  "error.projects.holdLimit": "Wartet: Das Thread-Limit ist {limit}. {place} steht in der Reihe.",
  "error.projects.holdOneTurn":
    "Wartet: Dieser Anbieter führt nur einen Zug gleichzeitig aus, und der Agent ist beschäftigt.",
  "error.projects.planNoBot": "Das Projekt hat keinen Agenten, der das Ziel planen kann.",
  "error.projects.planEnded": "Die Planung endete mit {outcome}.",
  "error.projects.planSaved": "{count} Aufgaben geplant. Sie warten auf Freigabe.",
  "error.projects.planNotSaved": "Der Plan wurde nicht gespeichert. {reason}",
  "error.projects.needsYou": "Braucht dich: {reason}",
  "error.projects.planNotStarted": "Die Planung hat nicht begonnen. {reason}",
  "error.projects.runNotResumable": "Nur eine wartende oder laufende Aufgabe kann eine Antwort bekommen.",
  "error.projects.runResumeRefused": "Diese Aufgabe ist bereit zur Prüfung. Gib sie frei oder schicke sie zurück.",
  "error.projects.planFolderInside": "Die Planung muss außerhalb des Projektordners laufen.",
  "error.projects.importNotWorkspace":
    "Dieser Ordner ist kein BrewBot-Arbeitsbereich. Er braucht einen projects-Ordner oder eine harness-Datenbank.",
  "error.projects.importNothing": "Wähle mindestens ein Projekt oder die nicht zugeordneten Aufgaben zum Importieren.",
  "error.projects.importFailed": "Der Import ist fehlgeschlagen. Es wurde nichts geändert.",
  "error.projects.documentPath":
    "Dieser Dokumentpfad ist nicht erlaubt. Wähle eine Datei im Dokumentordner des Projekts.",
  "error.projects.documentMissing": "Dieses Dokument gibt es nicht mehr.",
  "error.projects.documentExcluded":
    "Diese Datei kann nicht hinzugefügt werden. Sie sieht nach einem Geheimnis oder einem erzeugten Ordner aus.",
  "error.projects.documentNotFile": "Wähle eine normale Datei. Links und Ordner sind nicht erlaubt.",
  "error.projects.documentTooLarge": "Dokumente über 1 MB können nicht hinzugefügt werden.",
  "error.projects.documentExists": "Ein Dokument mit diesem Namen gibt es schon. Entferne es zuerst.",
  "error.projects.documentSection": "Wähle docs, plans oder map als Bereich.",
} as const satisfies PartialTranslation<typeof source>;
