import type { PartialTranslation } from "../../../message";
import type { messages as source } from "../../en/error/openfactory";

export const messages = {
  "error.openfactory.folderMissing": "選択したフォルダーはもう存在しません。もう一度選択してください。",
  "error.openfactory.nodeMissing":
    "OpenFactoryチェックにはこのコンピューターにNode.jsが必要ですが、見つかりませんでした。",
  "error.openfactory.timeout": "OpenFactoryチェックが長時間実行され、停止されました。",
  "error.openfactory.runFailed": "OpenFactoryチェックに失敗しました。",
  "error.openfactory.reportInvalid": "OpenFactoryチェックは読み取れるレポートを返しませんでした。",
} as const satisfies PartialTranslation<typeof source>;
