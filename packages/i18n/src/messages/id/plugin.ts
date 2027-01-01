import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/plugin";

export const messages = {
  "plugin.link.website": "Situs web",
  "plugin.link.privacyPolicy": "Kebijakan Privasi",
  "plugin.link.terms": "Ketentuan Layanan",
  "plugin.copyLink": "Salin tautan",
  "plugin.askPrompt": "Tanya {name}: {prompt}",
  "plugin.section.skills": "Keahlian",
  "plugin.section.information": "Informasi",
  "plugin.info.developer": "Pengembang",
  "plugin.info.category": "Kategori",
  "plugin.info.version": "Versi",
  "plugin.uninstallDialog.title": "Putuskan koneksi {name}?",
  "plugin.uninstallDialog.description":
    "Menghapus semua yang dipasang {name} di komputer ini. Hal lain di host dan agen ini tetap sama.",
  "plugin.uninstallDialog.confirm": "Putuskan koneksi",
  "plugin.uninstallDialog.appsLabel": "Aplikasi yang akan dihapus, {number}",
  "plugin.uninstallDialog.appsTitle": "Aplikasi yang dihapus dari host ini",
  "plugin.uninstallDialog.appsNote":
    "Alatnya tidak lagi tersedia dan BrewBot menghapus semua data masuk yang disimpan untuk aplikasi tersebut.",
  "plugin.uninstallDialog.skillsLabel": "Keahlian yang akan dihapus, {number}",
  "plugin.uninstallDialog.skillsTitle": "Keahlian yang dihapus dari {agentName}",
  "plugin.add.fileCount": { other: "{count} file" },
  "plugin.add.fileNames": "Nama file",
  "plugin.add.scripts": {
    other: "{count} file yang bisa dijalankan. Bot Anda bisa menjalankannya saat memakai skill ini.",
  },
  "plugin.add.noSkill":
    "BrewBot tidak menemukan skill untuk dimuat di paket ini, jadi tidak ada yang bisa ditambahkan.",
  "plugin.add.unsupported": "Tidak dimuat, jadi tidak ditambahkan: {parts}.",
  "plugin.update.loading": "Memeriksa sumber...",
  "plugin.update.latest": "{name} sudah versi terbaru. Tidak ada yang berubah.",
  "plugin.update.versionLabel": "Versi",
  "plugin.update.commitLabel": "Commit",
  "plugin.update.version": "{from} → {to}",
  "plugin.update.commit": "{from} → {to}",
  "plugin.update.added": "Skill ditambahkan: {skills}",
  "plugin.update.removed": "Skill dihapus: {skills}",
  "plugin.update.changed": "Skill diubah: {skills}",
  "plugin.update.scripts": "File yang bisa dijalankan baru atau berubah: {files}",
  "plugin.update.noSkillChange": "Tidak ada skill yang ditambahkan, dihapus, atau diubah.",
  "plugin.update.botsAffected": { other: "{count} bot memakai plugin ini." },
  "plugin.part.hook": "hook",
  "plugin.part.command": "perintah",
  "plugin.part.agent": "agen",
  "plugin.part.mcp": "server MCP",
} as const satisfies PartialTranslation<typeof source>;
