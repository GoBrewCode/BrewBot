import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/openfactory";

export const messages = {
  "openfactory.page.title": "Fabryka agentów",
  "openfactory.run.button": "Sprawdź folder",
  "openfactory.run.running": "Sprawdzanie…",
  "openfactory.run.failed": "Sprawdzenie OpenFactory nie powiodło się.",
  "openfactory.empty.title": "Nie uruchomiono jeszcze żadnego sprawdzenia.",
  "openfactory.empty.hint":
    "Wybierz folder projektu, aby zobaczyć, jak spełnia dziewięć kryteriów standardu fabryki agentów.",
  "openfactory.summary.meets": "Spełnia standard",
  "openfactory.summary.gaps": "Ma braki",
  "openfactory.summary.score": "{score} kryteriów spełnionych",
  "openfactory.summary.tool": "Sprawdzono z OpenFactory {tool}",
  "openfactory.table.criterion": "Kryterium",
  "openfactory.table.state": "Stan",
  "openfactory.table.evidence": "Dowód",
  "openfactory.state.pass": "Zaliczone",
  "openfactory.state.fail": "Nie zaliczone",
  "openfactory.state.ask": "Do pytania",
  "openfactory.state.skip": "Pominięte",
  "openfactory.level.problem": "Problem",
  "openfactory.level.missing": "Brak",
  "openfactory.level.ask": "Do pytania",
  "openfactory.level.warn": "Ostrzeżenie",
  "openfactory.answered.prefix": "Odpowiedziano spoza repozytorium:",
  "openfactory.answered.on": "dnia {on}",
  "openfactory.ask.explain":
    "„Do pytania” znaczy, że rzecz żyje poza repozytorium, na przykład harmonogram na koncie osoby albo narzędzie w podłączonej usłudze, więc sprawdzenie nie widzi jej.",
  "openfactory.ask.answerHow": "Odpowiadasz w pliku .openfactory.json w folderze, z tym co przejrzysz i dnia.",
  "openfactory.ask.note": "Odpowiedziano w .openfactory.json; odpowiedź wygasa po 180 dniach.",
  "openfactory.history.title": "Poprzednie sprawdzenia",
  "openfactory.history.rerun": "Sprawdź ponownie",
} as const satisfies PartialTranslation<typeof source>;
