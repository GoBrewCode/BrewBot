import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/phoneChat";

export const messages = {
  "phoneChat.unpaired.stale": "Kode yang dipindai sudah tidak berlaku. Pindai kode yang baru.",
  "phoneChat.chatEmpty": "Belum ada pesan. Tulis pesan pertama.",
  "phoneChat.jumpToLatest": "Ke pesan terbaru",
  "phoneChat.pin.ios":
    "Di iPhone: ketuk Bagikan, lalu Tambahkan ke Layar Utama. Di iPad: buka menu Safari, lalu Tambahkan ke Layar Utama.",
  "phoneChat.pin.android": "Buka menu Chrome, lalu Tambahkan ke Layar utama, lalu Instal.",
} as const satisfies PartialTranslation<typeof source>;
