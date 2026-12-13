# 初期設定のローカル Emulator

本番 Firebase には接続しません。プロジェクト ID は `demo-procom-local` です。
既存の一覧テスト用 Firestore Emulator（`127.0.0.1:8181`）とは別のポートを使います。

| 用途 | アドレス |
| --- | --- |
| Auth | `127.0.0.1:9099` |
| Firestore | `127.0.0.1:8282` |
| Storage | `127.0.0.1:9199` |
| Emulator Hub | `127.0.0.1:4401` |
| 画面確認用 Next.js | `127.0.0.1:3100` |

本番の鍵ファイルと `SESSION_PASSWORD` はこの起動方法では読みません。秘密情報をコマンドや手順書に書かないでください。

## PowerShell

作業ディレクトリは `procom-next` です。通常の `npm run dev` が起動している場合は、先に止めてください。

最初のターミナル:

```powershell
npm run emulators:start
```

`All emulators ready` と表示されるまで待ちます。このコマンドは本番プロジェクトを使いません。

画面を確認するときは、別のターミナルで次を実行します。

```powershell
npm run dev:emulator
```

ブラウザで `http://127.0.0.1:3100` を開きます。`3100` が使用中のときは、このコマンドは起動せずに停止します。

結合テストは、Emulator が3つとも起動しているときだけ実行します。テスト自身が `3100` で Next.js を短時間起動するので、`npm run dev:emulator` とは同時に実行しないでください。

```powershell
npm run test:onboarding:integration
```

Emulator が足りない場合、登録や保存は始まらずにエラーで終わります。

## PHOTO BOARD のテストデータ

本番のユーザーや Stripe は使いません。Emulator が起動しているときだけ、次で作り直せます。

```powershell
npx tsx --import ./scripts/onboarding-emulator/register-server-only.mjs scripts/onboarding-emulator/photo-board-seed.ts
```

契約中の「ボード確認」と、契約のない「無料確認」を作ります。パスワードは他のローカル確認と同じ `Testpass1` です。再実行すると、この2人の PHOTO BOARD だけ空に戻します。

保存済みの写真ごと残すときは、Emulator を止めてから書き出します。

```powershell
npx firebase emulators:export scripts/onboarding-emulator/export/photo-board --project demo-procom-local --config scripts/onboarding-emulator/firebase.json
```

次に開くとき:

```powershell
npm run emulators:start -- --import scripts/onboarding-emulator/export/photo-board --export-on-exit
```

## 退会失敗後の再試行

Emulator を起動してから `npx tsx scripts/pro-withdrawal-retry-entry.ts` を実行します。退会を模擬した処理と、Firestore Emulator 上で再開対象を判定する処理を検証します。
