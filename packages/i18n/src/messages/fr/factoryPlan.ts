import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/factoryPlan";

export const messages = {
  "factoryPlan.title": "Plan",
  "factoryPlan.loading": "Chargement du plan",
  "factoryPlan.error": "Le plan n’a pas pu être chargé.",
  "factoryPlan.empty": "Aucune tâche n’attend d’approbation. Ajoutez un objectif pour créer un plan.",
  "factoryPlan.newGoal": "Nouvel objectif",
  "factoryPlan.detail.difficulty": "Difficulté",
  "factoryPlan.detail.files": "Fichiers",
  "factoryPlan.detail.waitsFor": "Attend",
  "factoryPlan.detail.light": "Légère",
  "factoryPlan.detail.medium": "Moyenne",
  "factoryPlan.detail.heavy": "Lourde",
  "factoryPlan.detail.none": "--",
  "factoryPlan.failed.title": "Échec de la planification pour {goal}",
  "factoryPlan.failed.reason": "Raison : {reason}",
  "factoryPlan.replan.message": "Message pour le bot principal (facultatif)",
  "factoryPlan.replan.messagePlaceholder": "Par exemple : découpez le travail de connexion en tâches plus petites.",
  "factoryPlan.replan.button": "Redécouper",
  "factoryPlan.rules.title": "Règles",
  "factoryPlan.rules.rules": "Règles pour chaque fil",
  "factoryPlan.rules.rulesHint":
    "Une règle par ligne. Les fils lancés plus tard les reçoivent. Les fils en cours les reçoivent à leur prochain tour.",
  "factoryPlan.rules.testCommand": "Commande de test",
  "factoryPlan.rules.testCommandHint": "Exécutée après chaque tâche. Laissez vide s’il n’y a pas de test.",
  "factoryPlan.rules.doneWhen": "Une tâche est terminée quand",
  "factoryPlan.rules.doneWhenHint": "Utilisé pour une tâche qui n’a pas ses propres critères d’acceptation.",
  "factoryPlan.rules.testCommandPlaceholder": "Par exemple : bun test",
  "factoryPlan.rules.doneWhenPlaceholder":
    "Par exemple : les tests passent et la fonctionnalité marche dans l’application.",
  "factoryPlan.rules.save": "Enregistrer les règles",
  "factoryPlan.rules.saved": "Règles enregistrées.",
  "factoryPlan.rules.error": "Les règles n’ont pas pu être enregistrées.",
} as const satisfies PartialTranslation<typeof source>;
