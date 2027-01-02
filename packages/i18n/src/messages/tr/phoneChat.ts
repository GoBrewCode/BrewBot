import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/phoneChat";

export const messages = {
  "phoneChat.unpaired.stale": "Okunan kod artık geçerli değil. Yeni kodu okut.",
  "phoneChat.chatEmpty": "Henüz mesaj yok. İlk mesajı yaz.",
  "phoneChat.jumpToLatest": "Son mesaja git",
  "phoneChat.pin.ios":
    "iPhone'da: Paylaş'a dokunun, sonra Ana Ekrana Ekle'yi seçin. iPad'de: Safari menüsünü açın ve Ana Ekrana Ekle'yi seçin.",
  "phoneChat.pin.android": "Chrome menüsünü açın, Ana ekrana ekle'yi ve sonra Yükle'yi seçin.",
} as const satisfies PartialTranslation<typeof source>;
