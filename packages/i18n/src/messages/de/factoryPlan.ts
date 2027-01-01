import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/factoryPlan";

export const messages = {
  "factoryPlan.title": "Plan",
  "factoryPlan.loading": "Plan wird geladen",
  "factoryPlan.error": "Der Plan konnte nicht geladen werden.",
  "factoryPlan.empty": "Keine Aufgabe wartet auf Freigabe. Füge ein Ziel hinzu, um einen Plan zu erstellen.",
  "factoryPlan.newGoal": "Neues Ziel",
  "factoryPlan.detail.difficulty": "Schwierigkeit",
  "factoryPlan.detail.files": "Dateien",
  "factoryPlan.detail.waitsFor": "Wartet auf",
  "factoryPlan.detail.light": "Leicht",
  "factoryPlan.detail.medium": "Mittel",
  "factoryPlan.detail.heavy": "Schwer",
  "factoryPlan.detail.none": "--",
  "factoryPlan.failed.title": "Planung für {goal} fehlgeschlagen",
  "factoryPlan.failed.reason": "Grund: {reason}",
  "factoryPlan.replan.message": "Nachricht an den Hauptbot (optional)",
  "factoryPlan.replan.messagePlaceholder": "Zum Beispiel: Teile die Login-Arbeit in kleinere Aufgaben auf.",
  "factoryPlan.replan.button": "Neu aufteilen",
  "factoryPlan.rules.title": "Regeln",
  "factoryPlan.rules.rules": "Regeln für jeden Thread",
  "factoryPlan.rules.rulesHint":
    "Eine Regel pro Zeile. Später gestartete Threads erhalten sie. Laufende Threads erhalten sie mit ihrem nächsten Zug.",
  "factoryPlan.rules.testCommand": "Testbefehl",
  "factoryPlan.rules.testCommandHint": "Nach jeder Aufgabe ausführen. Leer lassen, wenn kein Test läuft.",
  "factoryPlan.rules.doneWhen": "Eine Aufgabe ist fertig, wenn",
  "factoryPlan.rules.doneWhenHint": "Für eine Aufgabe ohne eigene Abnahmekriterien.",
  "factoryPlan.rules.testCommandPlaceholder": "Zum Beispiel: bun test",
  "factoryPlan.rules.doneWhenPlaceholder":
    "Zum Beispiel: Die Tests laufen durch und das Feature funktioniert in der App.",
  "factoryPlan.rules.save": "Regeln speichern",
  "factoryPlan.rules.saved": "Regeln gespeichert.",
  "factoryPlan.rules.error": "Die Regeln konnten nicht gespeichert werden.",
} as const satisfies PartialTranslation<typeof source>;
