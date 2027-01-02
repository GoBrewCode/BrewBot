import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/phoneChat";

export const messages = {
  "phoneChat.unpaired.stale": "スキャンしたコードはもう無効です。新しいコードをスキャンしてください。",
  "phoneChat.chatEmpty": "メッセージはまだありません。最初のメッセージを書きましょう。",
  "phoneChat.jumpToLatest": "最新のメッセージへ",
  "phoneChat.pin.ios":
    "iPhone：「共有」をタップして「ホーム画面に追加」を選びます。iPad：Safariのメニューから「ホーム画面に追加」を選びます。",
  "phoneChat.pin.android": "Chromeのメニューを開き、「ホーム画面に追加」を選んで「インストール」を選びます。",
} as const satisfies PartialTranslation<typeof source>;
