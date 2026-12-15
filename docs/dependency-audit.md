# 依存関係監査の記録

Phase 2の追加修正は `27c5477`。オンラインのnpm監査は全依存54件から41件、本番依存20件から13件になった。本番依存のCriticalは0件。警告件数には親パッケージへの派生警告を含む。

| 依存経路 | 残存リスクと保留理由 |
| --- | --- |
| `firebase → @firebase/firestore → @grpc/grpc-js 1.9.16` | 本番依存のHigh 4件の根本原因。現行Firebase 11系の依存範囲内では残る2件のアドバイザリを解消できない。対象はgRPCサーバー側の証明書判定・エラー応答で、Procomに該当するサーバー実装は確認されていない。検証したstandaloneにはAdmin SDK側の修正済み `1.14.7` のみ含まれる。 |
| `firebase-tools → tar`、`node-gyp → tar` | 全依存に残るCritical。現行の親依存の範囲に全件を解消する版がなく、CLIのメジャー更新は別途検証が必要。本番standaloneにnpm依存として含まれない。開発CLIに信頼できないアーカイブを渡さない。 |
| 開発CLIの `basic-ftp`・`zod` | Highが残る。親依存の更新が必要で、今回のstandaloneへの組み込みは確認されていない。開発CLIは信頼できる接続先・入力でのみ使う。 |
| `uuid`・`@tootallnate/once` | 本番依存に残るModerate／Low。今回のCritical／High対応の範囲外として保留。 |

次回はオンライン監査で修正版の提供状況と、standaloneへの組み込み・実行経路を再確認する。
