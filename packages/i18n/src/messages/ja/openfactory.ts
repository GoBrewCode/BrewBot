import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/openfactory";

export const messages = {
  "openfactory.page.title": "エージェント工場",
  "openfactory.run.button": "フォルダーを点検",
  "openfactory.run.running": "点検中…",
  "openfactory.run.failed": "OpenFactory の点検に失敗しました。",
  "openfactory.empty.title": "まだ点検は実行されていません。",
  "openfactory.empty.hint":
    "プロジェクトのフォルダーを選ぶと、エージェント工場標準の 9 つの基準をどのくらい満たすかが分かります。",
  "openfactory.summary.meets": "標準を満たしています",
  "openfactory.summary.gaps": "未達があります",
  "openfactory.summary.score": "{score} 基準を達成",
  "openfactory.summary.tool": "OpenFactory {tool} で点検",
  "openfactory.table.criterion": "基準",
  "openfactory.table.state": "状態",
  "openfactory.table.evidence": "根拠",
  "openfactory.state.pass": "合格",
  "openfactory.state.fail": "不合格",
  "openfactory.state.ask": "要確認",
  "openfactory.state.skip": "スキップ",
  "openfactory.level.problem": "問題",
  "openfactory.level.missing": "欠落",
  "openfactory.level.ask": "要確認",
  "openfactory.level.warn": "警告",
  "openfactory.answered.prefix": "リポジトリの外で回答:",
  "openfactory.answered.on": "{on} に",
  "openfactory.ask.explain":
    "「要確認」は、そのものがリポジトリの外にあること、たとえば個人のアカウントの予定や接続サービスの道具を指し、点検からは見えません。",
  "openfactory.ask.answerHow": "フォルダー内の .openfactory.json で、見たものと日付を添えて答えます。",
  "openfactory.ask.note": ".openfactory.json で回答済み。回答は 180 日で失効します。",
  "openfactory.history.title": "過去の点検",
  "openfactory.history.rerun": "再点検",
} as const satisfies PartialTranslation<typeof source>;
