import type { PartialTranslation } from "../../../message";
import type { messages as source } from "../../en/status/host";

export const messages = {
  "status.host.registered": "この BrewBot を WebRTC アクセス用に登録しました。",
  "status.host.keyRotated": "サーバーキーを変更しました。ペアリング済みのデバイスはそのままです。",
  "status.host.identityUpdated": "サーバーの ID を更新しました。",
  "status.host.starting": "WebRTC ホストを起動しています…",
  "status.host.ready": "この BrewBot は WebRTC 接続の準備ができています。",
  "status.host.readyEmailSubject": "BrewBot サーバーの準備ができました",
  "status.host.readyEmailTitle": "サーバーの準備ができました",
  "status.host.readyEmailInstructions":
    "このメールアドレスで BrewBot にサインインしてください。次に、サーバー一覧から「{name}」を選択してください。",
  "status.host.readyEmailOpen": "BrewBot を開く",
  "status.host.readyEmailHelp": "お困りの場合は、このメールにご返信ください。",
  "status.host.readyEmailFooter": "このメールは、カスタムサーバーをご注文いただいた方にお送りしています。",
  "status.host.signalLost": "現在、ほかのデバイスからこの BrewBot に接続できません。再接続しています。",
  "status.host.stopping": "この BrewBot を非公開にしています…",
  "status.host.private": "この BrewBot は非公開です。",
  "status.host.removed": "この BrewBot はアカウントから削除されました。共有するには、もう一度公開してください。",
} as const satisfies PartialTranslation<typeof source>;
