import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/startup";

export const messages = {
  "startup.failedTitle": "Non è stato possibile avviare BrewBot",
  "startup.failedBody":
    "{message}\n\nI tuoi dati locali non sono stati reimpostati né sovrascritti. Per i passaggi di ripristino, consulta la guida alla risoluzione dei problemi.",
  "startup.damagedDataBody":
    "I dati di BrewBot su questo computer sono danneggiati e BrewBot non riesce ad aprirli. I tuoi dati locali non sono stati reimpostati né sovrascritti.\n\nNon eliminare la cartella dati di BrewBot. Fanne una copia prima di riprovare. Se BrewBot non si apre dopo alcuni tentativi, mostra una finestra di ripristino. Lì puoi esportare la diagnostica e inviare il file con la tua segnalazione.",
  "startup.archiveChangedTitle": "I file di BrewBot sono stati modificati",
  "startup.archiveChangedBody":
    "Un altro programma ha modificato il file app.asar di BrewBot. BrewBot ora funziona, ma non si aprirà più dopo la chiusura.\n\nPer ripararlo, installa di nuovo BrewBot. I tuoi dati locali restano.",
  "startup.archiveChangedDownload": "Scarica BrewBot",
  "startup.filesDamagedBody":
    "Alcuni file di BrewBot sono danneggiati o mancanti.\n\nPer ripararlo, installa di nuovo BrewBot. I tuoi dati locali restano.",
  "startup.newerDataUpdatingTitle": "Aggiornamento di BrewBot",
  "startup.newerDataUpdatingBody":
    "Una versione più recente di BrewBot ha salvato i tuoi dati. BrewBot installa l’ultima versione e poi si riapre.\n\nI tuoi dati locali non sono stati reimpostati né sovrascritti.",
  "startup.newerDataTitle": "Installa l’ultima versione di BrewBot",
  "startup.newerDataBody":
    "Una versione più recente di BrewBot ha salvato i tuoi dati e questa versione ({version}) non può aprirli. Installa l’ultima versione per aprire i tuoi dati.\n\nI tuoi dati locali non sono stati reimpostati né sovrascritti.",
  "startup.newerDataDownload": "Scarica BrewBot",
  "startup.newerDataGuide": "Apri guida",
  "startup.newerDataQuit": "Esci",
  "startup.newerDataLoopTitle": "L’ultima versione di BrewBot non si è aperta",
  "startup.newerDataLoopBody":
    "Una versione più recente di BrewBot ha salvato i tuoi dati e questa versione ({version}) non può aprirli. BrewBot {loopVersion} si è fermato prima di aprirsi più volte di seguito, quindi non viene installato di nuovo.\n\nInstalla una versione più recente di {loopVersion} quando sarà disponibile. Per ricevere aiuto, apri la guida.\n\nI tuoi dati locali non sono stati reimpostati né sovrascritti.",
  "startup.newerDataReleases": "Mostra versioni",
  "startup.windowBlockedTitle": "BrewBot non è riuscito ad aprire la sua finestra",
  "startup.windowBlockedBody":
    "Probabilmente un software di sicurezza su questo computer ha fermato la finestra di BrewBot. Installa l’ultima versione di BrewBot, poi avvialo di nuovo. Se BrewBot ancora non si apre, aggiungi BrewBot.exe come applicazione attendibile nel tuo software di sicurezza. Il Controllo intelligente delle app di Sicurezza di Windows non ha un’impostazione per questo.\n\nI tuoi dati locali non sono stati reimpostati né sovrascritti.",
  "startup.windowBlockedUpdatingBody":
    "Probabilmente un software di sicurezza su questo computer ha fermato la finestra di BrewBot. BrewBot installa l’ultima versione e poi si riapre.\n\nI tuoi dati locali non sono stati reimpostati né sovrascritti.",
  "startup.recoveryWindowTitle": "Ripristino di BrewBot",
  "startup.recoveryTitle": "BrewBot non si è aperto",
  "startup.recoveryBody": {
    one: "BrewBot {version} si è chiuso prima di aprirsi, {count} volta di seguito. I tuoi dati locali non sono stati reimpostati né sovrascritti.",
    other:
      "BrewBot {version} si è chiuso prima di aprirsi, {count} volte di seguito. I tuoi dati locali non sono stati reimpostati né sovrascritti.",
  },
  "startup.recoveryHint":
    "Riprova, oppure installa l’ultima versione che si è aperta. Per ricevere aiuto, esporta la diagnostica e invia il file con la tua segnalazione.",
  "startup.recoveryHintLatest":
    "BrewBot non ha trovato una versione precedente che possa aprire i tuoi dati. Riprova, oppure installa l’ultima versione. Per ricevere aiuto, esporta la diagnostica e invia il file con la tua segnalazione.",
  "startup.recoveryHintDamagedData":
    "I dati di BrewBot su questo computer sono danneggiati. Anche un’altra versione di BrewBot non riesce ad aprirli. Non eliminare la cartella dati: aprila e fanne una copia. Poi esporta la diagnostica e invia il file con la tua segnalazione.",
  "startup.recoveryRetry": "Riprova",
  "startup.recoveryPreviousVersion": "Scarica versione precedente",
  "startup.recoveryLatestVersion": "Scarica ultima versione",
  "startup.recoveryExportDiagnostics": "Esporta diagnostica",
  "startup.recoveryOpenDataFolder": "Apri cartella dati",
  "startup.recoveryQuit": "Esci",
  "startup.recoveryDiagnosticsSaved": "Il file di diagnostica è stato salvato.",
  "startup.recoveryActionFailed": "BrewBot non è riuscito a eseguire questa azione.",
  "startup.databaseCheckTitle": "Controllo del database",
  "startup.databaseCheckBody":
    "BrewBot controlla i tuoi dati prima di aprirsi. Con un database grande, può richiedere alcuni minuti.",
} as const satisfies PartialTranslation<typeof source>;
