import type { PartialTranslation } from "../../../message";
import type { messages as source } from "../../en/error/projects";

export const messages = {
  "error.projects.tokenExpired": "Le choix du dossier a expiré. Choisissez à nouveau le dossier.",
  "error.projects.notGit":
    "Ce dossier n’est pas un dépôt Git. Exécutez d’abord git init dedans, ou choisissez un autre dossier.",
  "error.projects.notRepoRoot":
    "Ce dossier se trouve dans un dépôt Git. Utiliser plutôt le dossier racine de ce dépôt ?",
  "error.projects.protectedFolder":
    "BrewBot ne peut pas utiliser ce dossier comme projet. Choisissez un dossier dans vos dossiers de travail.",
  "error.projects.nameInvalid": "Saisissez un nom de projet d’au plus 80 caractères.",
  "error.projects.branchInvalid":
    "Le nom de la branche principale n’est pas valide, ou la branche n’existe pas dans ce dépôt.",
  "error.projects.bareRepo":
    "Ce dossier appartient à un dépôt nu, qui n’a pas de dossier de travail. Choisissez un dossier avec une copie extraite.",
  "error.projects.channelArchived": "Ce canal est archivé. Restaurez-le avant d’ajouter un dossier.",
  "error.projects.folderInOtherProject": "Ce dossier appartient déjà à un autre projet.",
  "error.projects.leadNotMember": "Le bot principal doit aussi faire partie des bots du projet.",
  "error.projects.channelMissing": "Le canal choisi n’existe plus.",
  "error.projects.channelAlreadyProject": "Ce canal a déjà un projet.",
  "error.projects.projectMissing": "Ce projet n’existe plus.",
  "error.projects.threadLimitInvalid": "La limite de fils doit être un nombre entier de 1 à 64.",
  "error.projects.modelInvalid": "Le nom du modèle est trop long.",
  "error.projects.commandInvalid": "La commande de test doit comporter de 1 à 1000 caractères.",
  "error.projects.doneWhenInvalid": "Le texte de la condition de fin doit comporter de 1 à 4000 caractères.",
  "error.projects.reviewNoRun": "Cette tâche n’a pas encore de copie de travail, il n’y a donc rien à relire.",
  "error.projects.reviewWorktreeMissing":
    "BrewBot ne peut pas lire la copie de travail de cette tâche. Elle a peut-être été supprimée.",
  "error.projects.reviewItemMissing": "Cette tâche n’appartient pas à ce projet.",
  "error.projects.reviewDirty":
    "La copie de travail contient des modifications non validées. Validez-les, puis relisez.",
  "error.projects.reviewMoved": "La copie de travail a changé pendant la lecture par BrewBot. Relisez.",
  "error.projects.approveNotWaiting": "Cette tâche n’attend pas votre approbation.",
  "error.projects.approveStale": "La tâche a de nouvelles validations depuis votre dernière revue. Relisez-la.",
  "error.projects.reasonInvalid": "Écrivez la raison du renvoi de la tâche, en 2000 caractères au plus.",
  "error.projects.rulesFull":
    "Les règles du projet sont pleines. Raccourcissez-les dans Règles, puis renvoyez la tâche.",
  "error.projects.worktreeBusy":
    "La tâche est toujours en cours. Attendez qu’elle se termine avant de supprimer sa copie de travail.",
  "error.projects.fileOutside": "Ce fichier ne se trouve pas dans la copie de travail de la tâche.",
  "error.projects.fileLink": "Ce fichier est un lien vers un autre fichier. Ouvrez plutôt cet autre fichier.",
  "error.projects.fileNotText":
    "BrewBot ne peut modifier que des fichiers texte. Ouvrez ce fichier dans une autre app.",
  "error.projects.fileTooLarge": "Ce fichier est trop volumineux pour être modifié ici. Ouvrez-le dans une autre app.",
  "error.projects.fileChanged":
    "{path} a changé sur le disque après son ouverture. Votre texte est conservé ici. Copiez-le, puis rouvrez le fichier.",
  "error.projects.fileNoChange": "Les fichiers n’ont aucune modification à enregistrer.",
  "error.projects.copyKept": "BrewBot a conservé la copie de travail de cette tâche.",
  "error.projects.fileMissing": "Ce fichier n’existe plus dans la copie de travail de la tâche.",
  "error.projects.planNotJson": "La réponse ne contient aucun objet JSON.",
  "error.projects.planInvalidJson": "Le bot principal a envoyé un plan que BrewBot ne peut pas lire en JSON.",
  "error.projects.planNoTasks": "Le JSON ne contient aucune liste de tâches.",
  "error.projects.planTaskCount": "Le plan doit contenir de 1 à {max} tâches.",
  "error.projects.planTaskNotObject": "La tâche {index} n’est pas un objet.",
  "error.projects.planListField": "Tâche {id} : {field} doit être une liste.",
  "error.projects.planFieldInvalid": "Tâche {id} : {field} est absent ou trop long.",
  "error.projects.planAssignee": "La tâche {id} est assignée à un bot hors du canal.",
  "error.projects.planDifficulty": "Tâche {id} : la difficulté doit être légère, moyenne ou lourde.",
  "error.projects.planPath": "Le chemin de fichier {path} ne se trouve pas dans le dépôt.",
  "error.projects.planDuplicateId": "Deux tâches ont le même identifiant.",
  "error.projects.planUnknownDependency": "La tâche {id} dépend de la tâche inconnue {dependency}.",
  "error.projects.planSelfDependency": "La tâche {id} dépend d’elle-même.",
  "error.projects.planCycle": "La tâche {id} fait partie d’un cycle de dépendances.",
  "error.projects.reviewNotJson": "La réponse de revue ne contient aucun objet JSON.",
  "error.projects.reviewInvalid": "La réponse de revue n’a pas la forme requise : {field}.",
  "error.projects.runNoChange": "Le tour n’a produit aucune modification, rien n’a donc été validé.",
  "error.projects.runTurnEnded": "Le tour s’est terminé avec {outcome}.",
  "error.projects.runTestUnavailable":
    "Le test ne peut pas s’exécuter avec les écritures bloquées, rien n’a donc été vérifié.",
  "error.projects.runNoRounds": "Il ne reste aucun tour après {rounds}. {reason}",
  "error.projects.runReviewEnded": "La revue s’est terminée avec {outcome}.",
  "error.projects.reviewBySameBot":
    "Revu par le même bot qui a écrit la modification. Aucun autre bot n’est dans ce projet.",
  "error.projects.runReady": "Prête pour la revue et l’approbation.",
  "error.projects.runStopped": "Arrêtée par la personne. La copie de travail est conservée.",
  "error.projects.runItemRemoved": "La tâche a été supprimée. La copie de travail est conservée.",
  "error.projects.runBotLeft":
    "Cette tâche a besoin d’un bot : son bot a quitté le projet. La copie de travail est conservée. Assignez un bot pour continuer.",
  "error.projects.runNotStarted": "Non démarrée : {reason}",
  "error.projects.runStarted": "En cours dans un fil (modèle : {source}).",
  "error.projects.runRound": "Tour {round} sur {max}.",
  "error.projects.runReviewCannotStart": "La revue n’a pas pu démarrer : {reason}",
  "error.projects.runCopyChanged": "La copie de travail a changé pendant la revue. Renvoyez la tâche ou relisez-la.",
  "error.projects.holdDependency": "Attend que la tâche {task} soit terminée.",
  "error.projects.holdShares": "En attente : partage {path} avec la tâche {task}.",
  "error.projects.holdLimit": "En attente : la limite de fils est {limit}. Vous êtes en position {place}.",
  "error.projects.holdOneTurn": "En attente : ce fournisseur n’exécute qu’un tour à la fois, et le bot est occupé.",
  "error.projects.planNoBot": "Le projet n’a aucun bot pour planifier l’objectif.",
  "error.projects.planEnded": "La planification s’est terminée avec {outcome}.",
  "error.projects.planSaved": "{count} tâches planifiées. Elles attendent l’approbation.",
  "error.projects.planNotSaved": "Le plan n’a pas été enregistré. {reason}",
  "error.projects.needsYou": "Action requise : {reason}",
  "error.projects.planNotStarted": "La planification n’a pas démarré. {reason}",
  "error.projects.runNotResumable": "Seule une tâche en attente ou en cours peut recevoir une réponse.",
  "error.projects.runResumeRefused": "Cette tâche est prête pour la revue. Approuvez-la ou renvoyez-la à la place.",
  "error.projects.planFolderInside": "La planification doit être exécutée hors du dossier du projet.",
  "error.projects.importNotWorkspace":
    "Ce dossier n'est pas un espace de travail BrewBot. Il lui faut un dossier projects ou une base de données harness.",
  "error.projects.importNothing": "Choisissez au moins un projet ou le travail non assigné à importer.",
  "error.projects.importFailed": "L'import a échoué. Rien n'a été modifié.",
  "error.projects.documentPath":
    "Ce chemin de document n'est pas autorisé. Choisissez un fichier dans les documents du projet.",
  "error.projects.documentMissing": "Ce document n'existe plus.",
  "error.projects.documentExcluded":
    "Ce fichier ne peut pas être ajouté. Il ressemble à un secret ou à un dossier généré.",
  "error.projects.documentNotFile": "Choisissez un fichier normal. Les liens et les dossiers ne sont pas acceptés.",
  "error.projects.documentTooLarge": "Les documents de plus de 1 Mo ne peuvent pas être ajoutés.",
  "error.projects.documentExists": "Un document porte déjà ce nom. Supprimez-le d'abord.",
  "error.projects.documentSection": "Choisissez docs, plans ou map comme section.",
} as const satisfies PartialTranslation<typeof source>;
