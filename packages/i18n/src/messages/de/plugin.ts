import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/plugin";

export const messages = {
  "plugin.link.website": "Website",
  "plugin.link.privacyPolicy": "Datenschutzerklärung",
  "plugin.link.terms": "Nutzungsbedingungen",
  "plugin.copyLink": "Link kopieren",
  "plugin.askPrompt": "Frage {name}: {prompt}",
  "plugin.section.skills": "Fähigkeiten",
  "plugin.section.information": "Informationen",
  "plugin.info.developer": "Entwickler",
  "plugin.info.category": "Kategorie",
  "plugin.info.version": "Version",
  "plugin.uninstallDialog.title": "Verbindung zu {name} trennen?",
  "plugin.uninstallDialog.description":
    "Dies entfernt, was {name} auf diesem Computer installiert hat. Sonst ändert sich nichts an diesem Host oder Agenten.",
  "plugin.uninstallDialog.confirm": "Trennen",
  "plugin.uninstallDialog.appsLabel": "Zu entfernende Apps: {number}",
  "plugin.uninstallDialog.appsTitle": "Von diesem Host entfernte Apps",
  "plugin.uninstallDialog.appsNote":
    "Ihre Werkzeuge sind nicht mehr verfügbar. Von BrewBot gespeicherte Anmeldedaten für diese Apps werden entfernt.",
  "plugin.uninstallDialog.skillsLabel": "Zu entfernende Fähigkeiten: {number}",
  "plugin.uninstallDialog.skillsTitle": "Aus {agentName} entfernte Fähigkeiten",
  "plugin.add.fileCount": { one: "{count} Datei", other: "{count} Dateien" },
  "plugin.add.fileNames": "Dateinamen",
  "plugin.add.scripts": {
    one: "{count} ausführbare Datei. Dein Agent kann sie ausführen, wenn er diese Fähigkeit nutzt.",
    other: "{count} ausführbare Dateien. Dein Agent kann sie ausführen, wenn er diese Fähigkeit nutzt.",
  },
  "plugin.add.noSkill":
    "BrewBot hat in diesem Paket keine Fähigkeit zum Laden gefunden, deshalb kann nichts hinzugefügt werden.",
  "plugin.add.unsupported": "Nicht geladen, deshalb nicht hinzugefügt: {parts}.",
  "plugin.update.loading": "Quelle wird geprüft…",
  "plugin.update.latest": "{name} ist bereits die neueste Version. Nichts ändert sich.",
  "plugin.update.versionLabel": "Version",
  "plugin.update.commitLabel": "Commit",
  "plugin.update.version": "{from} → {to}",
  "plugin.update.commit": "{from} → {to}",
  "plugin.update.added": "Hinzugefügte Fähigkeiten: {skills}",
  "plugin.update.removed": "Entfernte Fähigkeiten: {skills}",
  "plugin.update.changed": "Geänderte Fähigkeiten: {skills}",
  "plugin.update.scripts": "Neue oder geänderte ausführbare Dateien: {files}",
  "plugin.update.noSkillChange": "Keine Fähigkeit wird hinzugefügt, entfernt oder geändert.",
  "plugin.update.botsAffected": {
    one: "{count} Agent nutzt dieses Plugin.",
    other: "{count} Agenten nutzen dieses Plugin.",
  },
  "plugin.part.hook": "Hooks",
  "plugin.part.command": "Befehle",
  "plugin.part.agent": "Agenten",
  "plugin.part.mcp": "MCP-Server",
} as const satisfies PartialTranslation<typeof source>;
