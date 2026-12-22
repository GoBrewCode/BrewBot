import type { PartialTranslation } from "../../../message";
import type { messages as source } from "../../en/mobile/share";

export const messages = {
  "mobile.share.signInTitle": "Masuk untuk berbagi",
  "mobile.share.signInDescription":
    "Pindai kode QR di BrewBot di komputer Anda. Lalu pilih agen atau saluran yang akan menerima konten yang Anda bagikan.",
  "mobile.share.reading": "Membaca konten yang dibagikan…",
  "mobile.share.readFailedTitle": "Gagal membaca konten yang dibagikan",
  "mobile.share.readFailed": "BrewBot gagal membaca konten yang Anda bagikan. Bagikan lagi.",
  "mobile.share.content": "Untuk dibagikan",
  "mobile.share.footer":
    "Obrolan terbuka dengan konten ini di kolom pesan. Tidak ada yang dikirim hingga Anda mengirimnya.",
  "mobile.share.sendFooter": "BrewBot mengirim konten ini, lalu membuka obrolan.",
  "mobile.share.lastUsed": "Terakhir digunakan",
  "mobile.share.noAgents": "Tidak ada agen atau saluran",
  "mobile.share.chooseAgent": "Pilih obrolan",
  "mobile.share.action": "Bagikan dengan {name}",
  "mobile.share.extension.send": "Kirim",
  "mobile.share.extension.footer": "BrewBot mengirim konten ini sekarang. Aplikasi tidak terbuka.",
  "mobile.share.extension.message": "Tambahkan pesan",
  "mobile.share.extension.sending": "Mengirim ke {name}…",
  "mobile.share.extension.sent": "Dikirim ke {name}",
  "mobile.share.extension.failed": "BrewBot gagal mengirim ini. Buka aplikasi untuk mengirimnya dari sana.",
  "mobile.share.extension.unconfirmed": "Server belum mengonfirmasi pesan. Periksa obrolan sebelum mengirim ulang.",
  "mobile.share.extension.openApp": "Buka BrewBot",
} as const satisfies PartialTranslation<typeof source>;
