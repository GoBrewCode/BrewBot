import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/openfactory";

export const messages = {
  "openfactory.page.title": "Фабрика агентов",
  "openfactory.run.button": "Проверить папку",
  "openfactory.run.running": "Идёт проверка…",
  "openfactory.run.failed": "Проверка OpenFactory не удалась.",
  "openfactory.empty.title": "Проверки ещё не запускались.",
  "openfactory.empty.hint":
    "Выберите папку проекта, чтобы увидеть, как она выполняет девять критериев стандарта фабрики агентов.",
  "openfactory.summary.meets": "Соответствует стандарту",
  "openfactory.summary.gaps": "Есть пробелы",
  "openfactory.summary.score": "Выполнено критериев: {score}",
  "openfactory.summary.tool": "Проверено с OpenFactory {tool}",
  "openfactory.table.criterion": "Критерий",
  "openfactory.table.state": "Состояние",
  "openfactory.table.evidence": "Доказательство",
  "openfactory.state.pass": "Пройдено",
  "openfactory.state.fail": "Провалено",
  "openfactory.state.ask": "Уточнить",
  "openfactory.state.skip": "Пропущено",
  "openfactory.level.problem": "Проблема",
  "openfactory.level.missing": "Отсутствует",
  "openfactory.level.ask": "Уточнить",
  "openfactory.level.warn": "Предупреждение",
  "openfactory.answered.prefix": "Ответ получен вне репозитория:",
  "openfactory.answered.on": "{on}",
  "openfactory.ask.explain":
    "«Уточнить» значит, что это живёт вне репозитория, например расписание в чьём-то аккаунте или инструмент в подключённом сервисе, поэтому проверка его не видит.",
  "openfactory.ask.answerHow": "Ответ вписывают в файл .openfactory.json в папке, с тем, что смотрели, и датой.",
  "openfactory.ask.note": "Ответ в .openfactory.json; ответ истекает через 180 дней.",
  "openfactory.history.title": "Прошлые проверки",
  "openfactory.history.rerun": "Проверить снова",
} as const satisfies PartialTranslation<typeof source>;
