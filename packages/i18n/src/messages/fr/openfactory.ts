import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/openfactory";

export const messages = {
  "openfactory.page.title": "Usine à agents",
  "openfactory.run.button": "Vérifier un dossier",
  "openfactory.run.running": "Vérification…",
  "openfactory.run.again": "Vérifier à nouveau",
  "openfactory.next.createTask": "Créer une tâche",
  "openfactory.run.failed": "La vérification OpenFactory a échoué.",
  "openfactory.empty.title": "Aucune vérification n'a encore été lancée.",
  "openfactory.empty.hint":
    "Choisis un dossier de projet pour voir comment il remplit les neuf critères du standard de l'usine à agents.",
  "openfactory.summary.meets": "Remplit le standard",
  "openfactory.summary.gaps": "Compte des manques",
  "openfactory.summary.score": "{score} critères remplis",
  "openfactory.summary.onWord": "{count} sur la parole de l'équipe",
  "openfactory.summary.leftOut": "{count} critères d'OpenFactory laissés de côté",
  "openfactory.row.own": "Propre à l'équipe",
  "openfactory.next.title": "Corriger d'abord",
  "openfactory.departments.title": "Départements",
  "openfactory.summary.tool": "Vérifié avec OpenFactory {tool}",
  "openfactory.table.criterion": "Critère",
  "openfactory.table.state": "État",
  "openfactory.table.evidence": "Preuve",
  "openfactory.state.pass": "Réussi",
  "openfactory.state.fail": "Échoué",
  "openfactory.state.ask": "À demander",
  "openfactory.state.skip": "Passé",
  "openfactory.level.problem": "Problème",
  "openfactory.level.missing": "Manquant",
  "openfactory.level.ask": "À demander",
  "openfactory.level.warn": "Avertissement",
  "openfactory.level.info": "Note",
  "openfactory.answered.prefix": "Répondu hors du dépôt :",
  "openfactory.answered.on": "le {on}",
  "openfactory.ask.explain":
    "« À demander » signifie que la chose vit hors du dépôt, comme un agenda dans le compte d'une personne ou un outil d'un service connecté ; la vérification ne peut pas le voir.",
  "openfactory.ask.answerHow":
    "Tu y réponds dans le fichier .openfactory.json du dossier, avec ce que tu as regardé et le jour.",
  "openfactory.ask.note": "Répondu dans .openfactory.json ; la réponse expire après 180 jours.",
  "openfactory.history.title": "Vérifications antérieures",
  "openfactory.history.rerun": "Vérifier à nouveau",
} as const satisfies PartialTranslation<typeof source>;
