import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/openfactory";

export const messages = {
  "openfactory.page.title": "Agentenfabriek",
  "openfactory.run.button": "Map controleren",
  "openfactory.run.running": "Bezig met controleren…",
  "openfactory.run.failed": "De OpenFactory-controle is mislukt.",
  "openfactory.empty.title": "Er is nog geen controle uitgevoerd.",
  "openfactory.empty.hint":
    "Kies een projectmap om te zien hoe de map aan de negen criteria van de agentenfabriek-standaard voldoet.",
  "openfactory.summary.meets": "Voldoet aan de standaard",
  "openfactory.summary.gaps": "Heeft hiaten",
  "openfactory.summary.score": "{score} criteria gehaald",
  "openfactory.summary.tool": "Gecontroleerd met OpenFactory {tool}",
  "openfactory.table.criterion": "Criterium",
  "openfactory.table.state": "Staat",
  "openfactory.table.evidence": "Bewijs",
  "openfactory.state.pass": "Gehaald",
  "openfactory.state.fail": "Gefaald",
  "openfactory.state.ask": "Vragen",
  "openfactory.state.skip": "Overgeslagen",
  "openfactory.level.problem": "Probleem",
  "openfactory.level.missing": "Ontbreekt",
  "openfactory.level.ask": "Vragen",
  "openfactory.level.warn": "Waarschuwing",
  "openfactory.answered.prefix": "Buiten de repo beantwoord:",
  "openfactory.answered.on": "op {on}",
  "openfactory.ask.explain":
    "„Vragen” betekent dat het ding buiten de repo leeft, zoals een planning in het account van iemand of een gereedschap in een verbonden dienst, zodat de controle het niet ziet.",
  "openfactory.ask.answerHow": "Je antwoordt in het bestand .openfactory.json in de map, met wat je bekeek en de dag.",
  "openfactory.ask.note": "Beantwoord in .openfactory.json; het antwoord vervalt na 180 dagen.",
  "openfactory.history.title": "Eerdere controles",
  "openfactory.history.rerun": "Opnieuw controleren",
} as const satisfies PartialTranslation<typeof source>;
