import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/openfactory";

export const messages = {
  "openfactory.page.title": "מפעל הסוכנים",
  "openfactory.run.button": "בדיקת תיקייה",
  "openfactory.run.running": "בודק…",
  "openfactory.run.failed": "בדיקת OpenFactory נכשלה.",
  "openfactory.empty.title": "עדיין לא רצה אף בדיקה.",
  "openfactory.empty.hint": "בחרו תיקיית פרויקט כדי לראות כיצד היא עומדת בתשעת הקריטריונים של תקן מפעל הסוכנים.",
  "openfactory.summary.meets": "עומד בתקן",
  "openfactory.summary.gaps": "יש פערים",
  "openfactory.summary.score": "{score} קריטריונים הושלמו",
  "openfactory.summary.tool": "נבדק עם OpenFactory {tool}",
  "openfactory.table.criterion": "קריטריון",
  "openfactory.table.state": "מצב",
  "openfactory.table.evidence": "ראיה",
  "openfactory.state.pass": "עבר",
  "openfactory.state.fail": "נכשל",
  "openfactory.state.ask": "לשאול",
  "openfactory.state.skip": "דולג",
  "openfactory.level.problem": "בעיה",
  "openfactory.level.missing": "חסר",
  "openfactory.level.ask": "לשאול",
  "openfactory.level.warn": "אזהרה",
  "openfactory.answered.prefix": "נענה מחוץ למאגר:",
  "openfactory.answered.on": "בתאריך {on}",
  "openfactory.ask.explain":
    "„לשאול” פירושו שהדבר נמצא מחוץ למאגר, כמו לוח זמנים בחשבון של מישהו או כלי בשירות מקושר, ולכן הבדיקה אינה רואה אותו.",
  "openfactory.ask.answerHow": "עונים בקובץ .openfactory.json בתיקייה, עם מה שנבדק והיום.",
  "openfactory.ask.note": "נענה ב-.openfactory.json; התשובה פגה לאחר 180 ימים.",
  "openfactory.history.title": "בדיקות קודמות",
  "openfactory.history.rerun": "בדיקה חוזרת",
} as const satisfies PartialTranslation<typeof source>;
