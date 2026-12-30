import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/openfactory";

export const messages = {
  "openfactory.page.title": "Fabbrica di agenti",
  "openfactory.run.button": "Controlla una cartella",
  "openfactory.run.running": "Verifica in corso…",
  "openfactory.run.failed": "La verifica OpenFactory non è riuscita.",
  "openfactory.empty.title": "Nessuna verifica eseguita finora.",
  "openfactory.empty.hint":
    "Scegli una cartella di progetto per vedere come soddisfa i nove criteri dello standard della fabbrica di agenti.",
  "openfactory.summary.meets": "Soddisfa lo standard",
  "openfactory.summary.gaps": "Presenta lacune",
  "openfactory.summary.score": "{score} criteri soddisfatti",
  "openfactory.summary.tool": "Verificato con OpenFactory {tool}",
  "openfactory.table.criterion": "Criterio",
  "openfactory.table.state": "Stato",
  "openfactory.table.evidence": "Prova",
  "openfactory.state.pass": "Superato",
  "openfactory.state.fail": "Non superato",
  "openfactory.state.ask": "Da chiedere",
  "openfactory.state.skip": "Saltato",
  "openfactory.level.problem": "Problema",
  "openfactory.level.missing": "Mancante",
  "openfactory.level.ask": "Da chiedere",
  "openfactory.level.warn": "Avviso",
  "openfactory.answered.prefix": "Risposto fuori dal repository:",
  "openfactory.answered.on": "il {on}",
  "openfactory.ask.explain":
    "«Da chiedere» significa che la cosa vive fuori dal repository, come una pianificazione nell'account di una persona o uno strumento in un servizio collegato, quindi la verifica non può vederla.",
  "openfactory.ask.answerHow": "Rispondi nel file .openfactory.json della cartella, con cosa hai guardato e il giorno.",
  "openfactory.ask.note": "Risposto in .openfactory.json; la risposta scade dopo 180 giorni.",
  "openfactory.history.title": "Verifiche precedenti",
  "openfactory.history.rerun": "Verifica di nuovo",
} as const satisfies PartialTranslation<typeof source>;
