import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/openfactory";

export const messages = {
  "openfactory.page.title": "Ajan fabrikası",
  "openfactory.run.button": "Bir klasörü denetle",
  "openfactory.run.running": "Denetleniyor…",
  "openfactory.run.failed": "OpenFactory denetimi başarısız oldu.",
  "openfactory.empty.title": "Henüz bir denetim çalıştırılmadı.",
  "openfactory.empty.hint":
    "Bir proje klasörü seçerek ajan fabrikası standardının dokuz ölçütünü nasıl karşıladığını gör.",
  "openfactory.summary.meets": "Standardı karşılıyor",
  "openfactory.summary.gaps": "Eksikler var",
  "openfactory.summary.score": "{score} ölçüt karşılandı",
  "openfactory.summary.tool": "OpenFactory {tool} ile denetlendi",
  "openfactory.table.criterion": "Ölçüt",
  "openfactory.table.state": "Durum",
  "openfactory.table.evidence": "Kanıt",
  "openfactory.state.pass": "Geçti",
  "openfactory.state.fail": "Kaldı",
  "openfactory.state.ask": "Soru",
  "openfactory.state.skip": "Atlandı",
  "openfactory.level.problem": "Sorun",
  "openfactory.level.missing": "Eksik",
  "openfactory.level.ask": "Soru",
  "openfactory.level.warn": "Uyarı",
  "openfactory.answered.prefix": "Depo dışından yanıtlandı:",
  "openfactory.answered.on": "{on}",
  "openfactory.ask.explain":
    "„Soru”, şeyin depo dışında yaşadığı anlamına gelir, örneğin birinin hesabındaki takvim veya bağlı bir hizmetteki araç; denetim onu göremez.",
  "openfactory.ask.answerHow": "Klasördeki .openfactory.json dosyasında, neye baktığını ve günü yazarak yanıtlarsın.",
  "openfactory.ask.note": ".openfactory.json içinde yanıtlandı; yanıt 180 gün sonra geçersiz olur.",
  "openfactory.history.title": "Önceki denetimler",
  "openfactory.history.rerun": "Yeniden denetle",
} as const satisfies PartialTranslation<typeof source>;
