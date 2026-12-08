# LIVE CALENDARのツイキャス連携運用

## 権利者からの削除依頼

1. [Procomのヘルプページ](https://procom.jp/help)に掲載している窓口で受け付ける。対象のツイキャス配信者ページ、問題のあるProcomプロフィールや予定、依頼者と配信者の関係を確認する。パスワード、認証トークン、本人確認書類の送信は求めない。
2. 配信者本人の場合は、依頼ごとの確認用文字列を本人が管理するツイキャスの公開プロフィール等に一時掲載してもらい、管理権限を確認する。文字列は確認後に消してもらう。代理人の場合は配信者本人・権利者の公式窓口など別経路から委任を照会する。確認できない依頼は理由を記録し、保留する。
3. 対象の配信者ページの識別子を公式API v2の Get User Info で照合し、応答の `user.id` を記録する。管理操作に使うのはこの固有ID。公開URLの `screen_id` や予定IDは変更・入力ミスを避けるため照合用に使う。
4. 管理者が連携を禁止する。禁止を記録すると、対象の表示と登録・同期が停止し、共有キャッシュと連携枠が削除される。利用者の連携設定は1回につき100件まで削除されるため、`more: false` になるまで同じ禁止操作を繰り返す。エラーや中断後は状態を確認し、`more: true` なら禁止を再実行する。
5. ログアウトした状態で対象プロフィールを再読み込みし、ツイキャスの対象予定が表示されないことを確認する。受領日、照合結果、対象ID、処理日時、担当者、確認結果をアクセス制限された対応記録に残し、依頼者へ結果を伝える。
6. 禁止解除は、本人・権利者の意思と解除の根拠を再確認し、記録したうえで管理者が実行する。削除済みの予定と連携設定は復元されない。利用者は改めて連携を登録する。

## 管理操作

Procomに `ADMIN_UIDS` で指定された管理者としてログインする。対象IDを指定し、本番のProcomと同じオリジンから操作する。例えば管理者のブラウザで、Procomページのコンソールを使う。

```js
const id = '照合済みの固有アカウントID';
const endpoint = '/api/admin/twitcasting-blocks/' + encodeURIComponent(id);
const status = await fetch(endpoint);
console.log(status.status, await status.json());
```

禁止または清掃の継続は `blocked: true`、確認を終えた解除は `blocked: false` を送る。

```js
const result = await fetch(endpoint, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ blocked: true }),
});
console.log(result.status, await result.json());
```

`more: true` の間は解除できない。禁止前に外部APIへ送信済みのリクエストは完了する場合があるが、取得結果からキャッシュや連携は再作成されない。利用者の手動予定およびツイキャス側の原本は利用者・配信者が管理する。再読み込み前の閲覧ページや外部検索サービスに表示された履歴は、Procom側の掲載停止とは別に扱う。

## 定期同期の有効化

公開が承認された段階で、RenderにツイキャスのAPI認証情報、32文字以上の `CALENDAR_PRO_TWITCASTING_REFRESH_SECRET` を設定する。API取得を許可するときに `CALENDAR_PRO_TWITCASTING_ENABLED=1`、取得停止中も清掃を継続するときは `CALENDAR_PRO_TWITCASTING_CLEANUP_ENABLED=1` を設定する。本番では模擬API用のポートを設定しない。

GitHub Actionsに同名の更新用Secretを登録する。既定ブランチの `.github/workflows/live-calendar-twitcasting.yml` は手動実行専用で、Actionsの「LIVE CALENDAR TwitCasting sync」から実行できる。最初はAPI取得を停止したまま、認証、応答、清掃を確認する。定期実行が承認された段階で、`.github/workflow-templates/live-calendar-twitcasting.yml` の `schedule` を反映すると30分間隔で起動する。

APIは1リクエストで最大10件を処理する。ジョブは `more` があれば同じ実行内で残件を処理し、`retryAt` があれば指定時刻まで待つ。全体30回／分のうち登録最大5回を差し引いても、通常は100件を処理するための同期枠を4分で確保できる。実行は最大32リクエストまたは12分を目安に打ち切り、処理できなかった分は次の定期実行で再開する。API取得は6時間ごとに期限を迎え、定期実行やジョブの遅延分だけ実際の取得時刻が後ろにずれる。期限切れの予定は読み出し時に非表示となり、清掃ジョブが保存データを削除する。HTTPエラー、連続失敗、処理の滞留を運用で確認する。
