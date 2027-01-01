import type { PartialTranslation } from "../../../message";
import type { messages as source } from "../../en/error/projectGit";

export const messages = {
  "error.projectGit.notGit": "Ce dossier n’est pas un dépôt Git.",
  "error.projectGit.noFolder": "Ce dossier ne peut pas servir de dossier de projet. Choisissez un autre dossier.",
  "error.projectGit.branchMissing": "La branche principale est introuvable dans ce dépôt.",
  "error.projectGit.worktreeFailed": "BrewBot n’a pas pu créer l’arbre de travail de la tâche.",
  "error.projectGit.dirty": "La tâche contient des modifications non validées. Validez-les ou annulez-les d’abord.",
  "error.projectGit.staleApproval": "La tâche a changé après son approbation. Vérifiez-la à nouveau.",
  "error.projectGit.conflict": "La tâche est en conflit avec la dernière branche principale.",
  "error.projectGit.testFailed": "Les tests ont échoué sur le résultat fusionné. Rien n’a été envoyé.",
  "error.projectGit.pushDenied": "Le dépôt distant a refusé le push. Vérifiez votre accès Git.",
  "error.projectGit.network": "Impossible de joindre le dépôt distant Git. Vérifiez votre connexion réseau.",
  "error.projectGit.protectedBranch": "Le dépôt distant protège la branche principale contre ce push.",
  "error.projectGit.timeout": "Une étape Git a duré trop longtemps et a été arrêtée.",
  "error.projectGit.failed": "Une étape Git a échoué.",
  "error.projectGit.mainCheckedOut":
    "La branche principale est extraite dans un autre dossier ou arbre de travail, donc BrewBot ne peut pas la mettre à jour ici.",
  "error.projectGit.invalidName": "Ce nom de branche ou de dossier n’est pas autorisé.",
  "error.projectGit.unmerged": "La tâche contient des validations qui ne sont pas encore dans la branche principale.",
  "error.projectGit.nothingToLand": "La tâche n’a aucune validation à fusionner dans la branche principale.",
  "error.projectGit.rootDirty":
    "Le dossier principal contient des modifications ou une fusion inachevée, donc BrewBot ne l’a pas mis à jour. Nettoyez-le et réessayez.",
  "error.projectGit.headMoved": "La tâche n’est plus sur sa propre branche. Vérifiez-la à nouveau.",
  "error.projectGit.worktreeLink":
    "Le dossier de la tâche n’est pas relié à son propre dépôt, donc BrewBot n’a pas exécuté Git dedans.",
  "error.projectGit.mergeInProgress":
    "La tâche contient une fusion de la branche principale non terminée. Résolvez les conflits et validez d’abord.",
  "error.projectGit.conflictMarkers":
    "Certains fichiers en conflit contiennent encore des marqueurs de conflit. Résolvez-les, puis validez à nouveau.",
  "error.projectGit.testUnconfined":
    "L'intégration ne peut pas exécuter la commande de test du projet sur cet ordinateur, car le test ne peut pas être confiné ici. Rien n'a été fusionné ni envoyé.",
  "error.projectGit.gitTooOld":
    "Cette version de Git ne peut pas fusionner la branche principale en toute sécurité, car ce dépôt utilise des filtres ou des pilotes de fusion Git. Installez une version plus récente de Git et réessayez.",
  "error.projectGit.remoteAmbiguous":
    "Ce dépôt a plusieurs dépôts distants et aucun n’est choisi pour la branche principale. Choisissez-en un d’abord.",
} as const satisfies PartialTranslation<typeof source>;
