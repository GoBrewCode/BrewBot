import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/openfactory";

export const messages = {
  "openfactory.page.title": "Fábrica de agentes",
  "openfactory.run.button": "Comprobar una carpeta",
  "openfactory.run.running": "Comprobando…",
  "openfactory.run.failed": "La comprobación de OpenFactory falló.",
  "openfactory.empty.title": "Todavía no se ha ejecutado ninguna comprobación.",
  "openfactory.empty.hint":
    "Elige una carpeta de proyecto para ver cómo cumple los nueve criterios del estándar de fábrica de agentes.",
  "openfactory.summary.meets": "Cumple el estándar",
  "openfactory.summary.gaps": "Tiene carencias",
  "openfactory.summary.score": "{score} criterios cumplidos",
  "openfactory.summary.tool": "Comprobado con OpenFactory {tool}",
  "openfactory.table.criterion": "Criterio",
  "openfactory.table.state": "Estado",
  "openfactory.table.evidence": "Evidencia",
  "openfactory.state.pass": "Aprobado",
  "openfactory.state.fail": "Suspenso",
  "openfactory.state.ask": "Pregunta",
  "openfactory.state.skip": "Omitido",
  "openfactory.level.problem": "Problema",
  "openfactory.level.missing": "Falta",
  "openfactory.level.ask": "Pregunta",
  "openfactory.level.warn": "Aviso",
  "openfactory.answered.prefix": "Respondido fuera del repositorio:",
  "openfactory.answered.on": "el {on}",
  "openfactory.ask.explain":
    "«Pregunta» significa que la cosa vive fuera del repositorio, como un calendario en la cuenta de una persona o una herramienta de un servicio conectado, así que la comprobación no puede verla.",
  "openfactory.ask.answerHow": "Respondes en el archivo .openfactory.json de la carpeta, con lo que miraste y el día.",
  "openfactory.ask.note": "Respondido en .openfactory.json; la respuesta caduca en 180 días.",
  "openfactory.history.title": "Comprobaciones anteriores",
  "openfactory.history.rerun": "Comprobar de nuevo",
} as const satisfies PartialTranslation<typeof source>;
