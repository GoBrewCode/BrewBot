import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/startup";

export const messages = {
  "startup.failedTitle": "BrewBot kan niet starten",
  "startup.failedBody":
    "{message}\n\nJe lokale gegevens zijn niet gereset of overschreven. Bekijk de handleiding voor probleemoplossing voor herstelstappen.",
  "startup.damagedDataBody":
    "De BrewBot-gegevens op deze computer zijn beschadigd, en BrewBot kan ze niet openen. Je lokale gegevens zijn niet teruggezet of overschreven.\n\nVerwijder de BrewBot-gegevensmap niet. Maak er een kopie van voordat je het opnieuw probeert. Als BrewBot na een paar pogingen niet opent, toont het een herstelvenster. Daar kun je de diagnose exporteren en het bestand meesturen met je melding.",
  "startup.archiveChangedTitle": "BrewBot-bestanden zijn gewijzigd",
  "startup.archiveChangedBody":
    "Een ander programma heeft het BrewBot-bestand app.asar gewijzigd. BrewBot werkt nu, maar opent niet meer nadat je het afsluit.\n\nInstalleer BrewBot opnieuw om het te herstellen. Je lokale gegevens blijven bewaard.",
  "startup.archiveChangedDownload": "BrewBot downloaden",
  "startup.filesDamagedBody":
    "Sommige BrewBot-bestanden zijn beschadigd of ontbreken.\n\nInstalleer BrewBot opnieuw om het te herstellen. Je lokale gegevens blijven bewaard.",
  "startup.newerDataUpdatingTitle": "BrewBot wordt bijgewerkt",
  "startup.newerDataUpdatingBody":
    "Een nieuwere versie van BrewBot heeft je gegevens opgeslagen. BrewBot installeert de nieuwste versie en opent daarna opnieuw.\n\nJe lokale gegevens zijn niet gereset of overschreven.",
  "startup.newerDataTitle": "Installeer de nieuwste BrewBot",
  "startup.newerDataBody":
    "Een nieuwere versie van BrewBot heeft je gegevens opgeslagen, en deze versie ({version}) kan ze niet openen. Installeer de nieuwste versie om je gegevens te openen.\n\nJe lokale gegevens zijn niet gereset of overschreven.",
  "startup.newerDataDownload": "BrewBot downloaden",
  "startup.newerDataGuide": "Gids openen",
  "startup.newerDataQuit": "Stoppen",
  "startup.newerDataLoopTitle": "De nieuwste BrewBot opende niet",
  "startup.newerDataLoopBody":
    "Een nieuwere versie van BrewBot heeft je gegevens opgeslagen, en deze versie ({version}) kan ze niet openen. BrewBot {loopVersion} stopte meerdere keren achter elkaar voordat het opende, dus het wordt niet opnieuw geïnstalleerd.\n\nInstalleer een versie nieuwer dan {loopVersion} zodra er een beschikbaar is. Open de gids voor hulp.\n\nJe lokale gegevens zijn niet gereset of overschreven.",
  "startup.newerDataReleases": "Versies tonen",
  "startup.windowBlockedTitle": "BrewBot kon zijn venster niet openen",
  "startup.windowBlockedBody":
    "Beveiligingssoftware op deze computer heeft het BrewBot-venster waarschijnlijk gestopt. Installeer de nieuwste versie van BrewBot en start het daarna opnieuw. Opent BrewBot dan nog steeds niet, voeg BrewBot.exe dan in je beveiligingssoftware toe als vertrouwde toepassing. Slim app-beheer in Windows-beveiliging heeft hier geen instelling voor.\n\nJe lokale gegevens zijn niet gereset of overschreven.",
  "startup.windowBlockedUpdatingBody":
    "Beveiligingssoftware op deze computer heeft het BrewBot-venster waarschijnlijk gestopt. BrewBot installeert de nieuwste versie en opent daarna opnieuw.\n\nJe lokale gegevens zijn niet gereset of overschreven.",
  "startup.recoveryWindowTitle": "BrewBot-herstel",
  "startup.recoveryTitle": "BrewBot is niet geopend",
  "startup.recoveryBody": {
    one: "BrewBot {version} stopte voordat het openging, {count} keer achter elkaar. Je lokale gegevens zijn niet gewist of overschreven.",
    other:
      "BrewBot {version} stopte voordat het openging, {count} keer achter elkaar. Je lokale gegevens zijn niet gewist of overschreven.",
  },
  "startup.recoveryHint":
    "Probeer het opnieuw, of installeer de laatste versie die wel opende. Exporteer voor hulp de diagnose en stuur het bestand mee met je melding.",
  "startup.recoveryHintLatest":
    "BrewBot vond geen eerdere versie die je gegevens kan openen. Probeer het opnieuw, of installeer de nieuwste versie. Exporteer voor hulp de diagnose en stuur het bestand mee met je melding.",
  "startup.recoveryHintDamagedData":
    "De BrewBot-gegevens op deze computer zijn beschadigd. Een andere versie van BrewBot kan ze ook niet openen. Verwijder de gegevensmap niet: open hem en maak een kopie. Exporteer daarna de diagnose en stuur het bestand mee met je melding.",
  "startup.recoveryRetry": "Opnieuw",
  "startup.recoveryPreviousVersion": "Vorige versie downloaden",
  "startup.recoveryLatestVersion": "Nieuwste versie downloaden",
  "startup.recoveryExportDiagnostics": "Diagnose exporteren",
  "startup.recoveryOpenDataFolder": "Gegevensmap openen",
  "startup.recoveryQuit": "Stoppen",
  "startup.recoveryDiagnosticsSaved": "Het diagnosebestand is opgeslagen.",
  "startup.recoveryActionFailed": "BrewBot kon deze actie niet uitvoeren.",
  "startup.databaseCheckTitle": "Database controleren",
  "startup.databaseCheckBody":
    "BrewBot controleert je gegevens voordat het opent. Bij een grote database kan dit een paar minuten duren.",
} as const satisfies PartialTranslation<typeof source>;
