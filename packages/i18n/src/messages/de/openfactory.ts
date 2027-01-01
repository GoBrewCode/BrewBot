import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/openfactory";

export const messages = {
  "openfactory.page.title": "Agentenfabrik",
  "openfactory.run.button": "Ordner prüfen",
  "openfactory.run.running": "Prüfung läuft…",
  "openfactory.run.again": "Erneut prüfen",
  "openfactory.next.createTask": "Aufgabe erstellen",
  "openfactory.run.failed": "Die OpenFactory-Prüfung ist fehlgeschlagen.",
  "openfactory.empty.title": "Es wurde noch keine Prüfung ausgeführt.",
  "openfactory.empty.hint":
    "Wähle einen Projektordner, um zu sehen, wie er die neun Kriterien des Agentenfabrik-Standards erfüllt.",
  "openfactory.summary.meets": "Erfüllt den Standard",
  "openfactory.summary.gaps": "Hat Lücken",
  "openfactory.summary.score": "{score} Kriterien erfüllt",
  "openfactory.summary.onWord": "{count} auf das Wort des Teams",
  "openfactory.summary.leftOut": "{count} OpenFactory-Kriterien ausgelassen",
  "openfactory.row.own": "Eigen des Teams",
  "openfactory.next.title": "Zuerst beheben",
  "openfactory.departments.title": "Abteilungen",
  "openfactory.summary.tool": "Geprüft mit OpenFactory {tool}",
  "openfactory.table.criterion": "Kriterium",
  "openfactory.table.state": "Zustand",
  "openfactory.table.evidence": "Beleg",
  "openfactory.state.pass": "Bestanden",
  "openfactory.state.fail": "Fehlgeschlagen",
  "openfactory.state.ask": "Nachfragen",
  "openfactory.state.skip": "Übersprungen",
  "openfactory.level.problem": "Problem",
  "openfactory.level.missing": "Fehlt",
  "openfactory.level.ask": "Nachfragen",
  "openfactory.level.warn": "Warnung",
  "openfactory.level.info": "Hinweis",
  "openfactory.answered.prefix": "Außerhalb des Repos beantwortet:",
  "openfactory.answered.on": "am {on}",
  "openfactory.ask.explain":
    "„Nachfragen“ heißt: Das Ding liegt außerhalb des Repos, etwa ein Zeitplan im Konto einer Person oder ein Werkzeug in einem verbundenen Dienst, darum sieht die Prüfung es nicht.",
  "openfactory.ask.answerHow":
    "Du antwortest dazu in der Datei .openfactory.json im Ordner, mit dem, was du angesehen hast, und dem Tag.",
  "openfactory.ask.note": "In .openfactory.json beantwortet; die Antwort läuft nach 180 Tagen ab.",
  "openfactory.history.title": "Frühere Prüfungen",
  "openfactory.history.rerun": "Erneut prüfen",
} as const satisfies PartialTranslation<typeof source>;
