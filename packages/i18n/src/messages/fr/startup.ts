import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/startup";

export const messages = {
  "startup.failedTitle": "BrewBot n’a pas pu démarrer",
  "startup.failedBody":
    "{message}\n\nVos données locales n’ont pas été réinitialisées ni écrasées. Consultez le guide de dépannage pour savoir comment récupérer la situation.",
  "startup.damagedDataBody":
    "Les données de BrewBot sur cet ordinateur sont endommagées, et BrewBot ne peut pas les ouvrir. Vos données locales n’ont pas été réinitialisées ni écrasées.\n\nNe supprimez pas le dossier des données de BrewBot. Faites-en une copie avant de réessayer. Si BrewBot ne s’ouvre pas après plusieurs essais, il affiche une fenêtre de récupération. Vous pourrez y exporter le diagnostic et envoyer le fichier avec votre rapport.",
  "startup.archiveChangedTitle": "Des fichiers de BrewBot ont été modifiés",
  "startup.archiveChangedBody":
    "Un autre programme a modifié le fichier app.asar de BrewBot. BrewBot fonctionne maintenant, mais il ne s’ouvrira plus après sa fermeture.\n\nPour le réparer, réinstallez BrewBot. Vos données locales sont conservées.",
  "startup.archiveChangedDownload": "Télécharger BrewBot",
  "startup.filesDamagedBody":
    "Certains fichiers de BrewBot sont endommagés ou manquants.\n\nPour le réparer, réinstallez BrewBot. Vos données locales sont conservées.",
  "startup.newerDataUpdatingTitle": "Mise à jour de BrewBot",
  "startup.newerDataUpdatingBody":
    "Une version plus récente de BrewBot a enregistré vos données. BrewBot installe la dernière version, puis se rouvre.\n\nVos données locales n’ont pas été réinitialisées ni écrasées.",
  "startup.newerDataTitle": "Installez la dernière version de BrewBot",
  "startup.newerDataBody":
    "Une version plus récente de BrewBot a enregistré vos données, et cette version ({version}) ne peut pas les ouvrir. Installez la dernière version pour ouvrir vos données.\n\nVos données locales n’ont pas été réinitialisées ni écrasées.",
  "startup.newerDataDownload": "Télécharger BrewBot",
  "startup.newerDataGuide": "Ouvrir le guide",
  "startup.newerDataQuit": "Quitter",
  "startup.newerDataLoopTitle": "La dernière version de BrewBot ne s’est pas ouverte",
  "startup.newerDataLoopBody":
    "Une version plus récente de BrewBot a enregistré vos données, et cette version ({version}) ne peut pas les ouvrir. BrewBot {loopVersion} s’est arrêté avant de s’ouvrir plusieurs fois de suite : il n’est donc pas réinstallé.\n\nInstallez une version plus récente que {loopVersion} dès qu’elle est disponible. Pour obtenir de l’aide, ouvrez le guide.\n\nVos données locales n’ont pas été réinitialisées ni écrasées.",
  "startup.newerDataReleases": "Voir les versions",
  "startup.windowBlockedTitle": "BrewBot n’a pas pu ouvrir sa fenêtre",
  "startup.windowBlockedBody":
    "Un logiciel de sécurité de cet ordinateur a probablement arrêté la fenêtre de BrewBot. Installez la dernière version de BrewBot, puis redémarrez-le. Si BrewBot ne s’ouvre toujours pas, ajoutez BrewBot.exe comme application de confiance dans votre logiciel de sécurité. Le Contrôle intelligent des applications de Sécurité Windows n’a pas de réglage pour cela.\n\nVos données locales n’ont pas été réinitialisées ni écrasées.",
  "startup.windowBlockedUpdatingBody":
    "Un logiciel de sécurité de cet ordinateur a probablement arrêté la fenêtre de BrewBot. BrewBot installe la dernière version, puis se rouvre.\n\nVos données locales n’ont pas été réinitialisées ni écrasées.",
  "startup.recoveryWindowTitle": "Récupération de BrewBot",
  "startup.recoveryTitle": "BrewBot ne s’est pas ouvert",
  "startup.recoveryBody": {
    one: "BrewBot {version} s’est arrêté avant de s’ouvrir, {count} fois de suite. Vos données locales n’ont pas été réinitialisées ni écrasées.",
    other:
      "BrewBot {version} s’est arrêté avant de s’ouvrir, {count} fois de suite. Vos données locales n’ont pas été réinitialisées ni écrasées.",
  },
  "startup.recoveryHint":
    "Réessayez, ou installez la dernière version qui s’est ouverte. Pour obtenir de l’aide, exportez le diagnostic et envoyez le fichier avec votre rapport.",
  "startup.recoveryHintLatest":
    "BrewBot n’a trouvé aucune version antérieure capable d’ouvrir vos données. Réessayez, ou installez la dernière version. Pour obtenir de l’aide, exportez le diagnostic et envoyez le fichier avec votre rapport.",
  "startup.recoveryHintDamagedData":
    "Les données de BrewBot sur cet ordinateur sont endommagées. Une autre version de BrewBot ne peut pas non plus les ouvrir. Ne supprimez pas le dossier des données : ouvrez-le et faites-en une copie. Exportez ensuite le diagnostic et envoyez le fichier avec votre rapport.",
  "startup.recoveryRetry": "Réessayer",
  "startup.recoveryPreviousVersion": "Télécharger la version précédente",
  "startup.recoveryLatestVersion": "Télécharger la dernière version",
  "startup.recoveryExportDiagnostics": "Exporter le diagnostic",
  "startup.recoveryOpenDataFolder": "Ouvrir le dossier des données",
  "startup.recoveryQuit": "Quitter",
  "startup.recoveryDiagnosticsSaved": "Le fichier de diagnostic est enregistré.",
  "startup.recoveryActionFailed": "BrewBot n’a pas pu effectuer cette action.",
  "startup.databaseCheckTitle": "Vérification de la base de données",
  "startup.databaseCheckBody":
    "BrewBot vérifie vos données avant de s’ouvrir. Avec une base de données volumineuse, cela peut prendre quelques minutes.",
} as const satisfies PartialTranslation<typeof source>;
