# Procom 開発環境

手動確認は開発用のクラウドFirebaseと `http://localhost:3000` を使う。Emulatorは既存の自動テスト専用。本番のドキュメント、ユーザー、鍵、Stripe契約はコピーしない。

現在の開発プロジェクトは `procom-dev-tokyo-20261209`（Procom Development）。Firestoreは東京、開発用Storageは無料使用枠対象の `US-CENTRAL1`。開発プロジェクト単体に月額500円の予算アラートがあり、実績の50%・80%・100%で通知する。

## クラウドの初回設定

1. 新たに環境を作り直す場合は、Firebase Consoleに権限のあるGoogleアカウントでログインし、`procom-dev` または `procom-dev-` で始まる未使用のプロジェクトIDを選ぶ。Google Analyticsはオフにする。CLIで行う場合は `npx firebase login` の後、`npx firebase projects:create NEW_DEV_PROJECT_ID --display-name "Procom Development"`。実際に作成したIDを以降の手順で使う。
2. Authenticationでメール／パスワードを有効化する。Authenticationの承認済みドメインに `localhost` を追加する。Firestoreは通常の既定データベースを本番モードで作成する。Firebaseのプロジェクト設定から開発用Webアプリを追加してSDK設定を取得する。
3. Cloud Storageは課金承認を得てから、**開発プロジェクトだけ**にBlazeを設定し、既定バケットを作成する。無料使用枠を使う場合は対象の米国リージョンを選択する。予算アラートは課金停止を保証しない。バケットの一般公開は不要。画像はアプリが発行するダウンロードURLで表示する。
4. プロジェクトIDを確認しながら、リポジトリのFirestore Rules、Indexes、Storage Rulesを適用する。現時点のStorage RulesはEmulator用の既存の全拒否ルールで、アップロードは認証済みのサーバールートを経由する。クラウド側のインデックスが有効になるまで待つ。

```powershell
npx firebase deploy --project procom-dev-tokyo-20261209 --config firebase.development.json --only firestore:rules,firestore:indexes
npx firebase deploy --project procom-dev-tokyo-20261209 --config firebase.development.json --only storage
```

5. 管理用に開発プロジェクト専用サービスアカウントを用意し、Firebase Authentication管理、Firestoreデータ読み書き、開発用Storageバケットのオブジェクト読み書きを許可する。例は `roles/firebaseauth.admin`、`roles/datastore.user`、対象バケットの `roles/storage.objectAdmin`。鍵発行が組織ポリシーで制限される場合は、管理者に専用アカウントの発行を依頼する。JSON鍵はユーザープロファイル内に保存し、Gitやチャットに添付しない。
6. 同じ開発プロジェクトで YouTube Data API v3 を有効にし、専用APIキーを作成して対象APIを YouTube Data API v3 に制限する。本番キーを共有しない。開発サーバーはYouTubeブロック・LIVE CALENDAR各200ユニット/日を米国太平洋時間で永続管理する。
7. Stripeは必要なときだけ専用Sandboxのテストキー、テスト用価格、Webhook署名鍵を設定する。決済は初期状態で無効。PROの表示・権限確認はシードのテスト契約を使える。Sandboxで決済を確認する場合はローカルにだけWebhookを転送し、開発用設定で `STRIPE_PRO_BILLING_ENABLED=1` と `STRIPE_PRO_CHECKOUT_ENABLED=1` を設定する。本番のWebhook設定を編集しない。

[Cloud Storageの課金要件](https://firebase.google.com/docs/storage/faqs-storage-changes-announced-sept-2024) · [Firebase CLI](https://firebase.google.com/docs/cli)

## ローカル設定と起動

Git除外済みの `user_data/development.env` を作成する。下記は項目例。値はすべて自分の開発用設定に置き換える。

```dotenv
FIREBASE_PROJECT_ID=procom-dev-tokyo-20261209
FIREBASE_KEY_PATH=C:/Users/YOUR_USER/.procom-development/firebase-admin.json
NEXT_PUBLIC_FIREBASE_API_KEY=
NEXT_PUBLIC_FIREBASE_APP_ID=
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=
SESSION_PASSWORD=
YOUTUBE_API_KEY=
# ツイキャスで実際に連携する場合は開発専用アプリの認証情報を設定
# TWITCASTING_CLIENT_ID=
# TWITCASTING_CLIENT_SECRET=
# Stripeは必要な場合のみ設定
# STRIPE_SECRET_KEY=
# STRIPE_WEBHOOK_SECRET=
# STRIPE_PRICE_PRO_INTRO=
# STRIPE_PRICE_PRO_STANDARD=
```

セッション鍵は開発専用で32文字以上にする。PowerShellでは `[Guid]::NewGuid().ToString('N') + [Guid]::NewGuid().ToString('N')` で生成できる。`.env.local` から設定をコピーしない。起動スクリプトは既存のdotenvと接続先の環境変数を遮断し、開発プロジェクト・サービスアカウント・バケットが一致しなければ起動を中止する。Analyticsと外部の定期ジョブは無効。YouTubeキーが空ならYouTube連携は無効。ツイキャスは開発環境でカードを表示し、認証情報が揃うと登録と `npm run dev:jobs` による同期が利用できる。

```powershell
npm run dev:seed
npm run dev
```

ポート3000をすでに使っている開発サーバーは、起動した端末で停止してから切り替える。`http://localhost:3000/login` にアクセスする。検索に必要なインデックス作成中はFirebase Consoleで進行状況を確認する。

一覧更新やYouTube同期の確認が必要なときだけ、別ターミナルで `npm run dev:jobs` を1回実行する。通常の開発では定期起動しない。30分間隔の挙動そのものを確認する場合だけ `npm run dev:jobs -- --watch` を使い、確認が終わったら停止する。通常のYouTube同期対象は6時間ごと。新規チャンネルは登録後の最初のローカル同期で取得する。

## 開発用ツイキャス連携

1. [ツイキャスの開発者ページ](https://twitcasting.tv/developer.php)にログインし、**Create New App** で「Procom Development」などの開発専用アプリを新規登録する。画面の必須項目は開発用途の情報を入力する。コールバックURLの入力を求められた場合は画面の要件に従い、開発用URLを指定する。LIVE CALENDARが使うのはAPI v2のアプリ単位のBasic認証なので、ユーザーのOAuth許可やアクセストークンの発行は不要。 [公式のアプリ登録と認証仕様](https://apiv2-doc.twitcasting.tv/#registration)
2. 新規アプリの `ClientID` と `ClientSecret` を、リポジトリ内のGit除外済みファイル `user_data/development.env` に保存する。本番アプリの設定やキーは使わない。値をチャット・ログ・Gitに貼り付けない。

   ```dotenv
   TWITCASTING_CLIENT_ID=開発専用アプリのClientID
   TWITCASTING_CLIENT_SECRET=開発専用アプリのClientSecret
   ```

3. `npm run dev` を再起動し、[localhost:3000](http://localhost:3000) に開発アカウントでログインする。LIVE CALENDARの「配信サービス連携」で、掲載権限のあるツイキャスアカウントのURLを登録し、「連携済み」を確認する。
4. 公開配信予定のあるアカウントを使い、別ターミナルで `npm run dev:jobs` を1回実行する。新規登録の初回取得は最大10分弱ずれるため、直後に `refreshed: 0` なら時間をおいて再実行する。ツイキャス同期の `failed: 0` と、プロフィールを再読み込みした際の配信予定表示を確認する。公開予定がない場合は表示される予定も0件になる。

同期は通常6時間ごと。登録は利用者ごとに1時間5回・最短30秒間隔、ツイキャスAPI呼び出しは全体で毎分30回、うち登録は毎分5回まで。手動同期も同じ制限を使う。`retryAt` が出たら時刻を過ぎてから再実行する。

## テストアカウントと復旧

`npm run dev:seed` は、管理者1、無料クリエイター2、PROクリエイター2、ファン2、新規1、非公開1、退会テスト1の計10アカウントと、架空の公開クリエイター50人を作成する。ログイン用メール・ランダムなパスワード・UIDはユーザープロファイル内の `.procom-development/accounts.json` に保存する。Windowsではこのディレクトリを他の利用者と共有しない。

Authの初期化を待つ初回だけ、`npm run dev:seed -- --showcase-only` で公開クリエイター50人を先に生成できる。ログイン用アカウントの生成には、Authの設定後に通常の `npm run dev:seed` を実行する。

- 管理者・無料・PRO・ファンで権限と編集UIを確認する。新規ユーザーは初期設定へ進み、非公開ユーザーのカレンダーは匿名閲覧者に表示されない。退会テストユーザーで退会後に再生成を確認できる。
- TOPと検索では「架空クリエイター」で表示とカテゴリを確認できる。生成データにはアバター画像、LIVE CALENDAR、PROブロックの配置、ファンのお気に入りと応援履歴を含む。YouTube連携は無料クリエイターで任意の公開チャンネルと配信URLを登録し、ローカル同期を実行する。

### 指定アカウントの即時同期

開発サーバーを起動し、対象のProcomアカウントでLIVE CALENDARに配信サービスを連携してから実行する。引数はログイン情報の一覧にあるProcomユーザーUID。

```powershell
npm run dev:sync-calendar -- youtube DevProcomFree01
npm run dev:sync-calendar -- twitcasting DevProcomFree01
npm run dev:sync-calendar -- twitch DevProcomFree01
```

指定した連携だけを通常の取得期限より前に同期できる。同じ共有チャンネルを連携しているアカウントには、更新後の予定が共通で反映される。API予算・クールダウン・排他制御は通常同期と同じ。本番ではコマンドと受け付けルートが拒否する。成功後の通常同期は6時間後が目安。

Twitchの開発専用アプリ設定と模擬データの登録手順は [Twitch連携運用](live-calendar-twitch-operations.md) を参照。
- 再生成時は開発サーバーとジョブを止めて `npm run dev:seed` を実行する。固定IDのテストデータを再生成し、既存のテスト用パスワードを再利用する。一覧にこのスクリプト外で作られたデータがあると、誤上書きを防ぐため処理を中止する。個別のアップロードや他のサービスに作成済みのオブジェクトまでは削除しない。
- 開発プロジェクトを切り替える場合は、古い `accounts.json` をユーザープロファイル内の別名へ退避し、新しい専用鍵・Webアプリ設定で作り直す。鍵を交換した場合は古い開発サーバーを停止し、新しい設定で動作確認してから旧開発鍵を無効化する。

## Stripe Sandbox の設定確認

`npx tsx scripts/pro-stripe-preflight.ts` は開発用設定を読み、設定の有無を表示します。Stripe Sandbox の価格も照会する場合は `--check-prices` を付けます。

`npx tsx scripts/pro-withdrawal-check.ts` は模擬データで検証します。`--sandbox` を付けた場合は、開発用 Stripe Sandbox に一時的な顧客と契約を作成し、解約の動作を確認します。
