# LIVE CALENDARのTwitch連携運用

## 公開条件

本番では `CALENDAR_PRO_TWITCH_ENABLED` と `CALENDAR_PRO_TWITCH_OPERATOR_APPROVED` が両方 `1` の場合にだけ、Twitch APIの取得と公開プロフィールへの表示を行う。LIVE CALENDARのTwitch連携は無料で提供する。**Twitch社の正式承認は未取得。** `CALENDAR_PRO_TWITCH_OPERATOR_APPROVED=1` はProcom運営者による公開判断を示す。停止時はRenderで `CALENDAR_PRO_TWITCH_ENABLED=0` に変更して再デプロイし、清掃は有効のままにする。取得停止中も `CALENDAR_PRO_TWITCH_CLEANUP_ENABLED=1` で清掃を実行できる。本番初回リリースから清掃フラグを有効にする。既存の配信サービス同期ワークフローは30分ごとに清掃・同期エンドポイントを呼び、HTTP 404も異常として検知する。予定の表示期限は取得から23時間で、清掃の実行間隔を含めて24時間以内の削除を目指す。表示期限はキャッシュの公開許可を意味しない。ジョブの停止・滞留は監視し、復旧後に清掃を実行する。

チャンネル本人または掲載権限者から明示的に取得・掲載の同意を得る。時刻とタイトルをTwitchへのリンクとともに表示する。同意撤回は「Twitch連携を解除・同意を撤回」で行う。退会時にも連携を削除し、最後の連携解除で共有キャッシュを消す。権利者の削除依頼はProcomのヘルプ窓口で受け付ける。権利者と対象チャンネルを照合したうえで、管理者が同一オリジンから `POST /api/admin/twitch-blocks/{broadcaster_id}` にJSON `{"blocked":true}` を送る。対象の表示、登録、同期を停止し、共有キャッシュと連携を削除する。解除承認後に同じルートへ `{"blocked":false}` を送っても古い連携は復元されない。

## 開発

`user_data/development.env` に `TWITCH_FIXTURE=1` を設定して `npm run dev` を再起動する。localhost:3000のLIVE CALENDARで `procom_demo` を登録すると、開発専用Firebaseで模擬予定を確認できる。Twitchへは送信しない。登録したProcomのUIDを指定して、開発サーバー起動中に `npm run dev:sync-calendar -- twitch UID` を実行する。

実APIを許可された開発用途で使うときは、[Twitch開発者コンソール](https://dev.twitch.tv/console/apps)で開発用と本番用のアプリを別々に登録する。メール認証と2FAが済んだアカウントで **Register Your Application** を選び、区別できる名前と開発用URL（例 `http://localhost:3000`）、用途に合うカテゴリを設定する。**Manage → New Secret** で別々の秘密鍵を発行する。開発用の `TWITCH_CLIENT_ID` と `TWITCH_CLIENT_SECRET` は `user_data/development.env` に保存し、`TWITCH_FIXTURE` を外して再起動する。本番用の値はRenderのサーバー環境変数に保存する。値はブラウザー、チャット、ログ、Gitに載せない。アプリ単位のClient Credentialsを使うため、配信者にOAuthログインを求めない。 [Twitch公式のアプリ登録手順](https://dev.twitch.tv/docs/authentication/register-app/)

1人1チャンネル、合計100連携。通常6時間ごとに、1チャンネルあたり最大2ページを取得する。登録は1人あたり1時間5回・最短30秒間隔。同期とテストコマンドは同じ排他とAPI制限を使う。429ではリセットまで取得を止める。途中失敗は既存予定を上書きしない。2ページで取り切れない場合、未確認の予定には元の表示期限を適用する。配信者がTwitchに登録した公開予定が対象。

## Twitchへの問い合わせ文案

件名案は「Twitch APIの公開配信予定をProcomのプロフィールに掲載する用途の確認」。

> Procomは配信者向けのプロフィール作成サービスです。掲載権限者から明示的な同意を得て、Twitch HelixのGet UsersとGet Channel Stream Scheduleから公開予定のタイトル・日時等を取得し、ログイン不要のプロフィール内カレンダーにTwitchへのリンクとともに表示したいと考えています。連携は無料で提供しており、Procomには別の有料機能があります。Twitchデータの販売、APIとしての再配布、広告ターゲティングは行いません。
>
> 最大100連携を6時間ごとに同期し、取得結果は複数プロフィールで共有する短期キャッシュとして保存します。予定は23時間で非表示とし、30分ごとの清掃で削除します。同意撤回や削除依頼にも対応します。
>
> この公開表示は開発者規約上許容されますか。無料の連携を商用サービス内で提供する場合に事前の書面承認は必要ですか。共有キャッシュの保存・表示、必要な出典表記、配信者の同意・権限確認、撤回時の削除について適用条件をご教示ください。必要な承認があれば、手続きもお知らせください。
