import type { PartialTranslation } from "../../../message";
import type { messages as source } from "../../en/status/messaging";

export const messages = {
  "status.messaging.working": "Sedang dikerjakan…",
  "status.messaging.queued": "Menunggu permintaan sebelumnya selesai. Jawaban akan muncul di sini.",
  "status.messaging.busy": "Terlalu banyak permintaan yang menunggu. Coba lagi nanti.",
  "status.messaging.requestRefused":
    "Pesan dari {name} tidak sampai ke agen karena terlalu banyak permintaan yang menunggu. Kirim ulang saat agen sudah senggang.",
  "status.messaging.failed": "BrewBot gagal menyelesaikan permintaan ini. Detailnya tersedia di host BrewBot.",
  "status.messaging.stalled":
    "Agen tidak menunjukkan kemajuan dalam waktu lama sehingga BrewBot mengakhiri permintaan ini. Kirim ulang pesan.",
  "status.messaging.noAnswer": "BrewBot selesai tanpa jawaban tertulis.",
  "status.messaging.noAgent": "Belum ada agen yang dapat menjawab di sini. Tambahkan Slack Orchestrator di BrewBot.",
  "status.messaging.delegated": "Rekan tim sedang mengerjakannya. Jawaban akan muncul di sini.",
  "status.messaging.delegatedBehindOtherWork":
    "Rekan tim akan mulai setelah menyelesaikan pekerjaan saat ini. Jawaban akan muncul di sini.",
  "status.messaging.delegatedTo": "Rekan tim {agent} sedang mengerjakannya. Jawaban akan muncul di sini.",
  "status.messaging.delegatedToBusy":
    "Rekan tim {agent} akan mulai setelah menyelesaikan pekerjaan saat ini. Jawaban akan muncul di sini.",
  "status.messaging.stopped": "Dihentikan.",
  "status.messaging.stop": "Hentikan",
  "status.messaging.approvalTitle": "BrewBot meminta persetujuan untuk melanjutkan.",
  "status.messaging.approvalTitleTeammate": "Rekan tim {agent} meminta persetujuan untuk melanjutkan.",
  "status.messaging.approvalCommand": "Jalankan perintah",
  "status.messaging.approvalFileChange": "Ubah file",
  "status.messaging.approvalPermissions": "Dapatkan izin tambahan",
  "status.messaging.approve": "Setujui",
  "status.messaging.deny": "Tolak",
  "status.messaging.approvedBy": "Disetujui oleh {user}.",
  "status.messaging.deniedBy": "Ditolak oleh {user}.",
  "status.messaging.answeredOnHost": "Dijawab di host BrewBot.",
  "status.messaging.requestInactive": "Permintaan ini sudah tidak aktif.",
  "status.messaging.onlyRequester": "Hanya {user} yang dapat melakukannya. Host BrewBot juga dapat menjawab.",
  "status.messaging.hostOnly": "Hanya host BrewBot yang dapat menjawab permintaan ini.",
  "status.messaging.filesSkipped": "Beberapa file tidak terkirim: {names}.",
  "status.messaging.orchestratorName": "Slack Orchestrator",
  "status.messaging.orchestratorTitle": "Membalas di Slack dan bertanya kepada tim",
  "status.messaging.discordNoAgent":
    "Belum ada agen yang dapat menjawab di sini. Tambahkan Discord Orchestrator di BrewBot.",
  "status.messaging.discordOrchestratorName": "Discord Orchestrator",
  "status.messaging.discordOrchestratorTitle": "Membalas di Discord dan bertanya kepada tim",
  "status.messaging.integrationsSection": "Integrasi",
  "status.messaging.signInReceived": "BrewBot menerima instalasi Slack. Anda dapat menutup tab ini.",
  "status.messaging.signInUnknown": "BrewBot tidak memulai instalasi Slack ini. Mulai lagi di BrewBot.",
  "status.messaging.telegramNoAgent":
    "Belum ada agen yang dapat menjawab di sini. Di BrewBot, buka Marketplace > Aplikasi > Telegram dan klik Tambahkan agen.",
  "status.messaging.telegramLinked":
    "BrewBot terhubung ke obrolan ini. Sebut {bot} atau balas pesan BrewBot untuk bertanya kepada agen.",
  "status.messaging.telegramNotLinked":
    "BrewBot belum terhubung ke obrolan ini. Untuk menghubungkannya, buka aplikasi BrewBot, buka Marketplace → Aplikasi → Telegram, lalu pilih Tambahkan ke grup atau Buka obrolan langsung.",
  "status.messaging.telegramLinkTaken":
    "Akun BrewBot lain terhubung ke obrolan ini. Untuk menghubungkannya ke BrewBot Anda, putuskan dahulu koneksi di akun lain melalui Marketplace → Aplikasi → Telegram → Putuskan koneksi.",
  "status.messaging.telegramLinkLimit":
    "Jumlah obrolan Telegram di server BrewBot ini sudah mencapai batas. Untuk menghubungkan obrolan ini, putuskan koneksi obrolan lain di BrewBot melalui Marketplace → Aplikasi → Telegram.",
  "status.messaging.telegramLinkExpired":
    "Tautan ini kedaluwarsa atau sudah digunakan. Di BrewBot, buka Marketplace → Aplikasi → Telegram dan pilih lagi Buka obrolan langsung atau Tambahkan ke grup.",
  "status.messaging.telegramLinkFailed":
    "BrewBot gagal menghubungkan obrolan ini. Tunggu beberapa menit. Lalu di BrewBot, buka Marketplace → Aplikasi → Telegram dan pilih lagi Tambahkan ke grup atau Buka obrolan langsung.",
  "status.messaging.telegramLinkRefusedGroup":
    "BrewBot gagal menghubungkan grup ini. Tautan mungkin kedaluwarsa, jumlah obrolan di server BrewBot sudah mencapai batas, atau akun BrewBot lain terhubung ke grup ini. Di BrewBot, buka Marketplace → Aplikasi → Telegram dan pilih Tambahkan ke grup lagi.",
  "status.messaging.telegramOrchestratorName": "Telegram Orchestrator",
  "status.messaging.telegramOrchestratorTitle": "Membalas di Telegram dan bertanya kepada tim",
  "status.messaging.whatsappGroupFailed": "Saya gagal menyelesaikan permintaan Anda.",
  "status.messaging.whatsappNoAgent":
    "Belum ada agen yang dapat menjawab di sini. Tambahkan WhatsApp Orchestrator di BrewBot.",
  "status.messaging.whatsappApprovalMenu": "Balas 1 untuk menyetujui atau 2 untuk menolak.",
  "status.messaging.whatsappStopMenu": "Balas stop untuk menghentikan.",
  "status.messaging.whatsappPairingCode":
    "Nomor ini hanya menjawab orang yang diizinkan pemiliknya. Berikan kode ini kepada pemilik: {code}",
  "status.messaging.whatsappPairingApproved": "Anda kini dapat mengirim permintaan ke nomor ini.",
  "status.messaging.whatsappOwnChat": "Kirim pesan ke diri sendiri",
  "status.messaging.whatsappWelcomeOwn":
    "👋 *BrewBot terhubung*\n\nTulis di sini untuk bertanya kepada agen Anda. WhatsApp Orchestrator akan menjawab atau menyerahkan pekerjaan kepada agen yang sesuai.\n\nKirim *stop* untuk menghentikan permintaan.",
  "status.messaging.whatsappWelcomeDedicated":
    "👋 *BrewBot terhubung*\n\nOrang yang Anda izinkan di BrewBot kini dapat mengirim pesan ke nomor ini. Orang baru akan menerima kode. Setujui kode itu di bagian Permintaan di BrewBot.\n\nKirim *stop* untuk menghentikan permintaan.",
  "status.messaging.whatsappOtherBrewBot":
    "BrewBot lain tertaut ke nomor WhatsApp ini sehingga Anda mungkin menerima dua jawaban. Untuk mengatasinya, buka Perangkat tertaut di WhatsApp pada ponsel Anda dan keluarkan BrewBot yang tidak Anda gunakan.",
  "status.messaging.whatsappPaused":
    "BrewBot berhenti menjawab di sini selama 10 menit karena terlalu banyak pesan masuk dalam waktu singkat. Jika BrewBot lain tertaut ke nomor ini, buka Perangkat tertaut di WhatsApp pada ponsel Anda dan keluarkan BrewBot yang tidak Anda gunakan.",
  "status.messaging.whatsappNotDelivered":
    "WhatsApp tidak menerima jawaban ini sehingga penerima tidak mendapatkannya.",
  "status.messaging.whatsappPartlyDelivered":
    "WhatsApp tidak menerima seluruh jawaban ini sehingga penerima hanya mendapatkan sebagian.",
  "status.messaging.whatsappOrchestratorName": "WhatsApp Orchestrator",
  "status.messaging.whatsappOrchestratorTitle": "Membalas di WhatsApp dan bertanya kepada tim",
} as const satisfies PartialTranslation<typeof source>;
