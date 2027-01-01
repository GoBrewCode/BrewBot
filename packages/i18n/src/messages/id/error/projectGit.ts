import type { PartialTranslation } from "../../../message";
import type { messages as source } from "../../en/error/projectGit";

export const messages = {
  "error.projectGit.notGit": "Folder ini bukan repositori git.",
  "error.projectGit.noFolder": "Folder ini tidak bisa dipakai sebagai folder proyek. Pilih folder lain.",
  "error.projectGit.branchMissing": "Cabang utama tidak ditemukan di repositori ini.",
  "error.projectGit.worktreeFailed": "BrewBot tidak bisa membuat worktree untuk tugas ini.",
  "error.projectGit.dirty": "Tugas ini punya perubahan yang belum di-commit. Commit atau buang dulu.",
  "error.projectGit.staleApproval": "Tugas berubah setelah disetujui. Tinjau ulang.",
  "error.projectGit.conflict": "Tugas ini bertabrakan dengan cabang utama terbaru.",
  "error.projectGit.testFailed": "Tes gagal pada hasil penggabungan. Tidak ada yang di-push.",
  "error.projectGit.pushDenied": "Remote menolak push. Periksa akses git Anda.",
  "error.projectGit.network": "Tidak bisa terhubung ke remote git. Periksa koneksi jaringan Anda.",
  "error.projectGit.protectedBranch": "Remote melindungi cabang utama dari push ini.",
  "error.projectGit.timeout": "Sebuah langkah git berjalan terlalu lama dan dihentikan.",
  "error.projectGit.failed": "Langkah git gagal.",
  "error.projectGit.mainCheckedOut":
    "Cabang utama sedang di-checkout di folder atau worktree lain, jadi BrewBot tidak bisa memperbaruinya di sini.",
  "error.projectGit.invalidName": "Nama cabang atau folder ini tidak diizinkan.",
  "error.projectGit.unmerged": "Tugas ini punya commit yang belum ada di cabang utama.",
  "error.projectGit.nothingToLand": "Tugas ini tidak punya commit untuk digabungkan ke cabang utama.",
  "error.projectGit.rootDirty":
    "Folder utama punya perubahan atau penggabungan yang belum selesai, jadi BrewBot tidak memperbaruinya. Bersihkan lalu coba lagi.",
  "error.projectGit.headMoved": "Tugas ini tidak lagi berada di cabangnya sendiri. Tinjau ulang tugas ini.",
  "error.projectGit.worktreeLink":
    "Folder tugas tidak terhubung ke repositorinya sendiri, jadi BrewBot tidak menjalankan git di sana.",
  "error.projectGit.mergeInProgress":
    "Tugas ini punya penggabungan cabang utama yang belum selesai. Selesaikan konflik lalu commit dulu.",
  "error.projectGit.conflictMarkers":
    "Beberapa file yang bertabrakan masih berisi penanda konflik. Selesaikan dulu, lalu commit lagi.",
  "error.projectGit.testUnconfined":
    "Landing tidak bisa menjalankan perintah tes proyek di komputer ini, karena tes tidak bisa dibatasi di sini. Tidak ada yang digabung atau didorong.",
  "error.projectGit.gitTooOld":
    "Versi git ini tidak bisa menggabungkan cabang utama dengan aman karena repositori ini memakai filter atau merge driver git. Pasang git yang lebih baru lalu coba lagi.",
  "error.projectGit.remoteAmbiguous":
    "Repositori ini punya lebih dari satu remote dan belum ada yang dipilih untuk cabang utama. Pilih satu dulu.",
} as const satisfies PartialTranslation<typeof source>;
