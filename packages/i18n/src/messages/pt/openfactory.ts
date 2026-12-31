import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/openfactory";

export const messages = {
  "openfactory.page.title": "Fábrica de agentes",
  "openfactory.run.button": "Verificar uma pasta",
  "openfactory.run.running": "A verificar…",
  "openfactory.run.failed": "A verificação do OpenFactory falhou.",
  "openfactory.empty.title": "Ainda não correu nenhuma verificação.",
  "openfactory.empty.hint":
    "Escolhe uma pasta de projeto para veres como cumpre os nove critérios do padrão da fábrica de agentes.",
  "openfactory.summary.meets": "Cumpre o padrão",
  "openfactory.summary.gaps": "Tem falhas",
  "openfactory.summary.score": "{score} critérios cumpridos",
  "openfactory.summary.tool": "Verificado com OpenFactory {tool}",
  "openfactory.table.criterion": "Critério",
  "openfactory.table.state": "Estado",
  "openfactory.table.evidence": "Evidência",
  "openfactory.state.pass": "Passou",
  "openfactory.state.fail": "Reprovou",
  "openfactory.state.ask": "A perguntar",
  "openfactory.state.skip": "Ignorado",
  "openfactory.level.problem": "Problema",
  "openfactory.level.missing": "Em falta",
  "openfactory.level.ask": "A perguntar",
  "openfactory.level.warn": "Aviso",
  "openfactory.answered.prefix": "Respondido fora do repositório:",
  "openfactory.answered.on": "em {on}",
  "openfactory.ask.explain":
    "„A perguntar” significa que a coisa vive fora do repositório, como um agendamento na conta de uma pessoa ou uma ferramenta num serviço ligado, por isso a verificação não a vê.",
  "openfactory.ask.answerHow": "Respondes no ficheiro .openfactory.json na pasta, com o que consultaste e o dia.",
  "openfactory.ask.note": "Respondido em .openfactory.json; a resposta expira após 180 dias.",
  "openfactory.history.title": "Verificações anteriores",
  "openfactory.history.rerun": "Verificar de novo",
} as const satisfies PartialTranslation<typeof source>;
