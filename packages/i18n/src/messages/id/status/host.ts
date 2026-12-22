import type { PartialTranslation } from "../../../message";
import type { messages as source } from "../../en/status/host";

export const messages = {
  "status.host.registered": "BrewBot ini telah didaftarkan untuk akses WebRTC.",
  "status.host.keyRotated": "Kunci server berubah. Perangkat tidak perlu dipasangkan ulang.",
  "status.host.identityUpdated": "Identitas server diperbarui.",
  "status.host.starting": "Memulai host WebRTC…",
  "status.host.ready": "BrewBot ini siap menerima koneksi WebRTC.",
  "status.host.readyEmailSubject": "Server BrewBot Anda siap",
  "status.host.readyEmailTitle": "Server Anda siap",
  "status.host.readyEmailInstructions":
    "Masuk ke BrewBot dengan alamat email ini. Lalu pilih {name} dari daftar server Anda.",
  "status.host.readyEmailOpen": "Buka BrewBot",
  "status.host.readyEmailHelp": "Perlu bantuan? Balas email ini.",
  "status.host.readyEmailFooter": "Anda menerima email ini karena memesan server khusus.",
  "status.host.signalLost": "Perangkat lain belum dapat menjangkau BrewBot ini. BrewBot sedang menghubungkan kembali.",
  "status.host.stopping": "Menjadikan BrewBot ini pribadi…",
  "status.host.private": "BrewBot ini bersifat pribadi.",
  "status.host.removed": "BrewBot ini telah dihapus dari akun Anda. Publikasikan lagi untuk membagikannya.",
} as const satisfies PartialTranslation<typeof source>;
