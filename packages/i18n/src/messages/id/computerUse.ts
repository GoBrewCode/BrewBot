import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/computerUse";

export const messages = {
  "computerUse.permission.screenRecording.title": "Perekaman Layar",
  "computerUse.permission.screenRecording.description": "Mengizinkan BrewBot melihat jendela aplikasi.",
  "computerUse.permission.screenRecording.stillMissing":
    "Jika sakelar sudah aktif, hapus BrewBot dari Perekaman Layar & Audio Sistem dengan tombol −, lalu tambahkan lagi. Setelah itu, mulai ulang BrewBot.",
  "computerUse.permission.screenRecording.pane": "Perekaman Layar & Audio Sistem",
  "computerUse.permission.accessibility.title": "Aksesibilitas",
  "computerUse.permission.accessibility.description": "Mengizinkan BrewBot mengeklik dan mengetik.",
  "computerUse.permission.accessibility.stillMissing":
    "Jika sakelar sudah aktif, hapus BrewBot dari Aksesibilitas dengan tombol −, lalu tambahkan lagi.",
  "computerUse.permission.accessibility.pane": "Aksesibilitas",
  "computerUse.error.check": "BrewBot tidak dapat memeriksa Kendali Komputer.",
  "computerUse.error.openSettings": "BrewBot tidak dapat membuka Pengaturan Sistem.",
  "computerUse.error.startDriver": "BrewBot tidak dapat memulai driver Kendali Komputer.",
  "computerUse.checkAgain": "Periksa lagi",
  "computerUse.checking": "Memeriksa Kendali Komputer",
  "computerUse.unavailable.title": "Kendali Komputer belum tersedia",
  "computerUse.permissions.title": "Izin sistem",
  "computerUse.permissions.description": "macOS mengelola izin.",
  "computerUse.browserProfileAccess.title": "Gunakan profil browser yang sudah masuk",
  "computerUse.browserProfileAccess.description":
    "Semua agen dengan Kendali Komputer di komputer ini dapat menggunakan proses debug jarak jauh untuk mengakses akun Anda di Chrome dan browser lain yang didukung. Mengubah pengaturan ini akan memulai ulang Kendali Komputer.",
  "computerUse.ready.title": "Kendali Komputer siap",
  "computerUse.ready.description":
    "BrewBot dapat melihat dan berinteraksi dengan aplikasi di komputer ini. Sistem ini tidak meminta izin tambahan.",
  "computerUse.limited.title": "Kendali Komputer terbatas di desktop ini",
  "computerUse.openSettingsFailed.title": "Gagal membuka Pengaturan Sistem",
  "computerUse.restartRequired.title": "Perlu dimulai ulang",
  "computerUse.restartRequired.description":
    "macOS masih memblokir klik dan pengetikan. Jika ini terjadi lagi setelah mulai ulang, hapus BrewBot dari Aksesibilitas dan tambahkan kembali.",
  "computerUse.restartRequired.action": "Mulai ulang BrewBot",
  "computerUse.compact.title": "Aktifkan Kendali Komputer",
  "computerUse.compact.description": "Izinkan BrewBot melihat dan berinteraksi dengan aplikasi di komputer ini.",
  "computerUse.granted": "Diberikan",
  "computerUse.opening": "Membuka…",
  "computerUse.manage": "Kelola",
  "computerUse.grant": "Berikan",
  "computerUse.manageLabel": "Kelola {permission}",
  "computerUse.grantLabel": "Berikan {permission}",
  "computerUse.help.title": "Aktifkan {permission}",
  "computerUse.help.enabled": "{permission} aktif",
  "computerUse.help.enableApp": "Aktifkan sakelar di samping {name}.",
  "computerUse.help.ifMissing": "Jika aplikasi tidak ada, seret aplikasi ke daftar.",
  "computerUse.help.select": "Tekan {shortcut} untuk memilih area.",
  "computerUse.help.reopen": "Jika diminta macOS, tutup dan buka kembali {name}.",
  "computerUse.help.dragLabel": "Seret {name} ke Pengaturan Sistem atau tekan untuk menampilkannya di Finder",
  "computerUse.help.showInFinder": "Tampilkan di Finder",
  "computerUse.help.revealFailed": "Aplikasi tidak dapat ditampilkan di Finder.",
  "computerUse.help.dragFailed": "Aplikasi tidak dapat diseret.",
  "computerUse.highlight.working": "BrewBot sedang bekerja di {title}",
} as const satisfies PartialTranslation<typeof source>;
