import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/plugin";

export const messages = {
  "plugin.link.website": "İnternet sitesi",
  "plugin.link.privacyPolicy": "Gizlilik Bildirimi",
  "plugin.link.terms": "Kullanım Koşulları",
  "plugin.copyLink": "Linki kopyala",
  "plugin.askPrompt": "{name} adlı ajana sor: {prompt}",
  "plugin.section.skills": "Becerileri",
  "plugin.section.information": "Bilgi",
  "plugin.info.developer": "Yapımcı",
  "plugin.info.category": "Kategorisi",
  "plugin.info.version": "Sürümü",

  "plugin.uninstallDialog.title": "{name} bağlantısı kesilsin mi?",
  "plugin.uninstallDialog.description":
    "Bu işlem, {name} uygulamasının bu bilgisayara kurduklarını kaldırır. Bu ana makinede veya bu ajanda başka hiçbir şey değişmez.",
  "plugin.uninstallDialog.confirm": "Bağlantıyı kes",
  "plugin.uninstallDialog.appsLabel": "Silinecek uygulamalar, {number}",
  "plugin.uninstallDialog.appsTitle": "Bu ana makineden çıkarılan uygulamalar",
  "plugin.uninstallDialog.appsNote":
    "Araçları kullanılamaz olur ve BrewBot'un onlar için sakladığı oturum bilgileri unutulur.",
  "plugin.uninstallDialog.skillsLabel": "Silinecek beceriler, {number}",
  "plugin.uninstallDialog.skillsTitle": "{agentName} ajanından çıkarılan beceriler",
  "plugin.add.fileCount": { one: "{count} dosya", other: "{count} dosya" },
  "plugin.add.fileNames": "Dosya adları",
  "plugin.add.scripts": {
    one: "{count} çalıştırılabilir dosya. Botunuz bu beceriyi kullandığında çalıştırabilir.",
    other: "{count} çalıştırılabilir dosya. Botunuz bu beceriyi kullandığında çalıştırabilir.",
  },
  "plugin.add.noSkill": "BrewBot bu pakette yüklenecek bir beceri bulamadı, bu yüzden bir şey eklenemez.",
  "plugin.add.unsupported": "Yüklenmediği için eklenmedi: {parts}.",
  "plugin.update.loading": "Kaynak kontrol ediliyor...",
  "plugin.update.latest": "{name} zaten en son sürüm. Hiçbir şey değişmez.",
  "plugin.update.versionLabel": "Sürüm",
  "plugin.update.commitLabel": "Commit",
  "plugin.update.version": "{from} → {to}",
  "plugin.update.commit": "{from} → {to}",
  "plugin.update.added": "Eklenen beceriler: {skills}",
  "plugin.update.removed": "Kaldırılan beceriler: {skills}",
  "plugin.update.changed": "Değişen beceriler: {skills}",
  "plugin.update.scripts": "Yeni veya değişen çalıştırılabilir dosyalar: {files}",
  "plugin.update.noSkillChange": "Hiçbir beceri eklenmez, kaldırılmaz veya değiştirilmez.",
  "plugin.update.botsAffected": {
    one: "{count} bot bu eklentiyi kullanıyor.",
    other: "{count} bot bu eklentiyi kullanıyor.",
  },
  "plugin.part.hook": "kancalar",
  "plugin.part.command": "komutlar",
  "plugin.part.agent": "ajanlar",
  "plugin.part.mcp": "MCP sunucuları",
} as const satisfies PartialTranslation<typeof source>;
