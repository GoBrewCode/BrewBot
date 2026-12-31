import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/openfactory";

export const messages = {
  "openfactory.page.title": "مصنع الوكلاء",
  "openfactory.run.button": "فحص مجلد",
  "openfactory.run.running": "جارٍ الفحص…",
  "openfactory.run.failed": "فشل فحص OpenFactory.",
  "openfactory.empty.title": "لم يُشغَّل أي فحص بعد.",
  "openfactory.empty.hint": "اختر مجلد مشروع لترى مستوفاه لمعايير مصنع الوكلاء التسعة.",
  "openfactory.summary.meets": "مستوفٍ للمعيار",
  "openfactory.summary.gaps": "به فجوات",
  "openfactory.summary.score": "{score} معيارًا مستوفى",
  "openfactory.summary.tool": "فُحص باستخدام OpenFactory {tool}",
  "openfactory.table.criterion": "المعيار",
  "openfactory.table.state": "الحالة",
  "openfactory.table.evidence": "الدليل",
  "openfactory.state.pass": "ناجح",
  "openfactory.state.fail": "فاشل",
  "openfactory.state.ask": "يسأل",
  "openfactory.state.skip": "متجاهل",
  "openfactory.level.problem": "مشكلة",
  "openfactory.level.missing": "مفقود",
  "openfactory.level.ask": "يسأل",
  "openfactory.level.warn": "تحذير",
  "openfactory.answered.prefix": "أُجيب من خارج المستودع:",
  "openfactory.answered.on": "في {on}",
  "openfactory.ask.explain":
    "«يسأل» تعني أن الشيء يقع خارج المستودع، مثل جدول في حساب شخص أو أداة في خدمة مرتبطة، فلا يستطيع الفحص رؤيته.",
  "openfactory.ask.answerHow": "تجيب عنها في ملف openfactory.json داخل المجلد، مع ما نظرت إليه واليوم.",
  "openfactory.ask.note": "أُجيب في openfactory.json؛ وتنتهي الإجابة بعد 180 يومًا.",
  "openfactory.history.title": "فحوصات سابقة",
  "openfactory.history.rerun": "افحص مجددًا",
} as const satisfies PartialTranslation<typeof source>;
