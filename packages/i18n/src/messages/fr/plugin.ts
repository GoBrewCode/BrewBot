import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/plugin";

export const messages = {
  "plugin.link.website": "Site web",
  "plugin.link.privacyPolicy": "Politique de confidentialité",
  "plugin.link.terms": "Conditions d’utilisation",
  "plugin.copyLink": "Copier le lien",
  "plugin.askPrompt": "Demander à {name} : {prompt}",
  "plugin.section.skills": "Compétences",
  "plugin.section.information": "Informations",
  "plugin.info.developer": "Développeur",
  "plugin.info.category": "Catégorie",
  "plugin.info.version": "Version",

  "plugin.uninstallDialog.title": "Déconnecter {name} ?",
  "plugin.uninstallDialog.description":
    "Cette action supprime ce que {name} a installé sur cet ordinateur. Rien d’autre ne change sur cet hôte ni sur cet agent.",
  "plugin.uninstallDialog.confirm": "Déconnecter",
  "plugin.uninstallDialog.appsLabel": "Apps à supprimer : {number}",
  "plugin.uninstallDialog.appsTitle": "Apps supprimées de cet hôte",
  "plugin.uninstallDialog.appsNote":
    "Leurs outils ne sont plus disponibles, et BrewBot oublie les connexions qu’il gardait pour elles.",
  "plugin.uninstallDialog.skillsLabel": "Compétences à supprimer : {number}",
  "plugin.uninstallDialog.skillsTitle": "Compétences supprimées de {agentName}",
  "plugin.add.fileCount": { one: "{count} fichier", other: "{count} fichiers" },
  "plugin.add.fileNames": "Noms des fichiers",
  "plugin.add.scripts": {
    one: "{count} fichier exécutable. Votre bot peut l’exécuter lorsqu’il utilise cette compétence.",
    other: "{count} fichiers exécutables. Votre bot peut les exécuter lorsqu’il utilise cette compétence.",
  },
  "plugin.add.noSkill": "BrewBot n’a trouvé aucune compétence à charger dans ce paquet, donc rien ne peut être ajouté.",
  "plugin.add.unsupported": "Non chargé, donc non ajouté : {parts}.",
  "plugin.update.loading": "Vérification de la source...",
  "plugin.update.latest": "{name} est déjà la dernière version. Rien ne change.",
  "plugin.update.versionLabel": "Version",
  "plugin.update.commitLabel": "Validation",
  "plugin.update.version": "{from} → {to}",
  "plugin.update.commit": "{from} → {to}",
  "plugin.update.added": "Compétences ajoutées : {skills}",
  "plugin.update.removed": "Compétences supprimées : {skills}",
  "plugin.update.changed": "Compétences modifiées : {skills}",
  "plugin.update.scripts": "Fichiers exécutables nouveaux ou modifiés : {files}",
  "plugin.update.noSkillChange": "Aucune compétence n’est ajoutée, supprimée ou modifiée.",
  "plugin.update.botsAffected": {
    one: "{count} bot utilise cette extension.",
    other: "{count} bots utilisent cette extension.",
  },
  "plugin.part.hook": "hooks",
  "plugin.part.command": "commandes",
  "plugin.part.agent": "agents",
  "plugin.part.mcp": "serveurs MCP",
} as const satisfies PartialTranslation<typeof source>;
