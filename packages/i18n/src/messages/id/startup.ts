import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/startup";

export const messages = {
  "startup.failedTitle": "BrewBot gagal dimulai",
  "startup.failedBody":
    "{message}\n\nData lokal Anda tidak direset atau ditimpa. Lihat langkah pemulihan di panduan pemecahan masalah.",
  "startup.damagedDataBody":
    "Data BrewBot di komputer ini rusak dan BrewBot tidak dapat membukanya. Data lokal Anda tidak direset atau ditimpa.\n\nJangan hapus folder data BrewBot. Buat salinan folder sebelum mencoba lagi. Jika BrewBot tidak terbuka setelah beberapa kali dicoba, jendela pemulihan akan muncul. Di sana Anda dapat mengekspor data diagnostik dan mengirim filenya bersama laporan Anda.",
  "startup.archiveChangedTitle": "File BrewBot berubah",
  "startup.archiveChangedBody":
    "Program lain mengubah file app.asar milik BrewBot. BrewBot masih berjalan, tetapi tidak akan bisa dibuka lagi setelah Anda keluar.\n\nUntuk memperbaiki BrewBot, pasang ulang aplikasinya. Data lokal Anda tetap tersimpan.",
  "startup.archiveChangedDownload": "Unduh BrewBot",
  "startup.filesDamagedBody":
    "Beberapa file BrewBot rusak atau hilang.\n\nUntuk memperbaiki BrewBot, pasang ulang aplikasinya. Data lokal Anda tetap tersimpan.",
  "startup.newerDataUpdatingTitle": "Memperbarui BrewBot",
  "startup.newerDataUpdatingBody":
    "Versi BrewBot yang lebih baru menyimpan data Anda. BrewBot akan memasang versi terbaru, lalu terbuka kembali.\n\nData lokal Anda tidak direset atau ditimpa.",
  "startup.newerDataTitle": "Pasang BrewBot terbaru",
  "startup.newerDataBody":
    "Versi BrewBot yang lebih baru menyimpan data Anda dan versi ini ({version}) tidak dapat membukanya. Pasang versi terbaru untuk membuka data Anda.\n\nData lokal Anda tidak direset atau ditimpa.",
  "startup.newerDataDownload": "Unduh BrewBot",
  "startup.newerDataGuide": "Buka panduan",
  "startup.newerDataQuit": "Keluar",
  "startup.newerDataLoopTitle": "BrewBot terbaru gagal dibuka",
  "startup.newerDataLoopBody":
    "Versi BrewBot yang lebih baru menyimpan data Anda dan versi ini ({version}) tidak dapat membukanya. BrewBot {loopVersion} berhenti sebelum terbuka beberapa kali berturut-turut sehingga tidak dipasang ulang.\n\nPasang versi yang lebih baru dari {loopVersion} saat tersedia. Untuk mendapatkan bantuan, buka panduan.\n\nData lokal Anda tidak direset atau ditimpa.",
  "startup.newerDataReleases": "Tampilkan rilis",
  "startup.windowBlockedTitle": "BrewBot gagal membuka jendelanya",
  "startup.windowBlockedBody":
    "Perangkat lunak keamanan di komputer ini mungkin memblokir jendela BrewBot. Pasang BrewBot versi terbaru, lalu jalankan kembali. Jika BrewBot masih tidak terbuka, tambahkan BrewBot.exe sebagai aplikasi tepercaya di perangkat lunak keamanan Anda. Smart App Control di Windows Security tidak menyediakan pengaturan ini.\n\nData lokal Anda tidak direset atau ditimpa.",
  "startup.windowBlockedUpdatingBody":
    "Perangkat lunak keamanan di komputer ini mungkin memblokir jendela BrewBot. BrewBot akan memasang versi terbaru, lalu terbuka kembali.\n\nData lokal Anda tidak direset atau ditimpa.",
  "startup.recoveryWindowTitle": "Pemulihan BrewBot",
  "startup.recoveryTitle": "BrewBot gagal dibuka",
  "startup.recoveryBody": {
    other:
      "BrewBot {version} berhenti sebelum terbuka sebanyak {count} kali berturut-turut. Data lokal Anda tidak direset atau ditimpa.",
  },
  "startup.recoveryHint":
    "Coba lagi atau pasang versi terakhir yang berhasil dibuka. Untuk mendapatkan bantuan, ekspor data diagnostik dan kirim filenya bersama laporan Anda.",
  "startup.recoveryHintLatest":
    "BrewBot tidak menemukan versi lama yang dapat membuka data Anda. Coba lagi atau pasang versi terbaru. Untuk mendapatkan bantuan, ekspor data diagnostik dan kirim filenya bersama laporan Anda.",
  "startup.recoveryHintDamagedData":
    "Data BrewBot di komputer ini rusak. Versi BrewBot lain juga tidak dapat membukanya. Jangan hapus folder data. Buka folder itu dan buat salinan. Lalu ekspor data diagnostik dan kirim filenya bersama laporan Anda.",
  "startup.recoveryRetry": "Coba lagi",
  "startup.recoveryPreviousVersion": "Unduh versi sebelumnya",
  "startup.recoveryLatestVersion": "Unduh versi terbaru",
  "startup.recoveryExportDiagnostics": "Ekspor data diagnostik",
  "startup.recoveryOpenDataFolder": "Buka folder data",
  "startup.recoveryQuit": "Keluar",
  "startup.recoveryDiagnosticsSaved": "File diagnostik disimpan.",
  "startup.recoveryActionFailed": "BrewBot gagal melakukan tindakan ini.",
  "startup.databaseCheckTitle": "Memeriksa basis data",
  "startup.databaseCheckBody":
    "BrewBot memeriksa data Anda sebelum dibuka. Untuk basis data besar, proses ini dapat memakan waktu beberapa menit.",
} as const satisfies PartialTranslation<typeof source>;
