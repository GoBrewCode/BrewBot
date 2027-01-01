import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/openfactory";

export const messages = {
  "openfactory.page.title": "Pabrik agen",
  "openfactory.run.button": "Periksa folder",
  "openfactory.run.running": "Memeriksa…",
  "openfactory.run.again": "Periksa lagi",
  "openfactory.next.createTask": "Buat tugas",
  "openfactory.run.failed": "Pemeriksaan OpenFactory gagal.",
  "openfactory.empty.title": "Belum ada pemeriksaan yang dijalankan.",
  "openfactory.empty.hint":
    "Pilih folder proyek untuk melihat bagaimana proyek memenuhi sembilan kriteria standar pabrik agen.",
  "openfactory.summary.meets": "Memenuhi standar",
  "openfactory.summary.gaps": "Masih ada celah",
  "openfactory.summary.score": "{score} kriteria terpenuhi",
  "openfactory.summary.onWord": "{count} atas kata tim",
  "openfactory.summary.leftOut": "{count} kriteria OpenFactory ditinggalkan",
  "openfactory.row.own": "Milik tim",
  "openfactory.next.title": "Perbaiki dulu",
  "openfactory.departments.title": "Departemen",
  "openfactory.summary.tool": "Diperiksa dengan OpenFactory {tool}",
  "openfactory.table.criterion": "Kriteria",
  "openfactory.table.state": "Status",
  "openfactory.table.evidence": "Bukti",
  "openfactory.state.pass": "Lulus",
  "openfactory.state.fail": "Gagal",
  "openfactory.state.ask": "Perlu tanya",
  "openfactory.state.skip": "Dilewati",
  "openfactory.level.problem": "Masalah",
  "openfactory.level.missing": "Hilang",
  "openfactory.level.ask": "Perlu tanya",
  "openfactory.level.warn": "Peringatan",
  "openfactory.level.info": "Catatan",
  "openfactory.answered.prefix": "Dijawab di luar repo:",
  "openfactory.answered.on": "pada {on}",
  "openfactory.ask.explain":
    "„Perlu tanya” berarti hal itu ada di luar repo, misalnya jadwal di akun seseorang atau alat di layanan terhubung, jadi pemeriksaan tidak bisa melihatnya.",
  "openfactory.ask.answerHow":
    "Kamu menjawabnya di berkas .openfactory.json di folder tersebut, dengan apa yang kamu periksa dan harinya.",
  "openfactory.ask.note": "Dijawab di .openfactory.json; jawaban kedaluwarsa setelah 180 hari.",
  "openfactory.history.title": "Pemeriksaan sebelumnya",
  "openfactory.history.rerun": "Periksa lagi",
} as const satisfies PartialTranslation<typeof source>;
