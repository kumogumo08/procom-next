# PRO権限の移行

1. 対象環境の `STRIPE_PRICE_PRO_STANDARD` と `STRIPE_PRICE_PRO_INTRO` を確認する。現行設定から外した正規の既存契約価格がある場合は、実際の Price ID を `STRIPE_PRICE_PRO_LEGACY_IDS` にカンマ区切りで指定する。この変数の価格は新規Checkoutでは使用されない。本番の既存Webhook・移行スクリプトは `STRIPE_PRO_BILLING_ENABLED=1` と、Subscription・Invoice・Invoice Payment を読み取れる対象環境のStripe鍵が必要。Webhookには既存の署名用Secretも引き続き必要。
2. 厳格判定を配信する前に、対象環境の接続設定を与えた隔離チェックアウトで、有効な既存契約（`active` と `past_due`）をUIDごとに確認する。下記のコマンドは既定で読み取り専用。Stripeの契約・価格・初回請求と決済、Firestoreの所有者・状態・期間を照合する。

   ```text
   npx tsx --import ./scripts/onboarding-emulator/register-server-only.mjs scripts/pro-entitlement-backfill.ts <uid>
   ```

3. 確認できたUIDに対してのみ、運用承認後に同じコマンドの末尾へ `--apply` を付ける。書き込むのは `billing/{uid}.entitlement` だけ。照合後に文書が変更されると書き込みは失敗するため、再確認してからやり直す。同期不一致や決済未確認などの結果は、配信前に原因を確認する。署名済みWebhookの処理済みイベントを削除する必要はない。
4. 対象となる既存契約の決済確認情報が入ってから配信する。確認情報のない旧文書でも契約・表示用価格・PHOTO BOARDの保存データは残る。権限は、検証済みの移行または後続Webhookで決済を確認するまで付与されない。

通常の閲覧・編集が参照するのはFirestoreだけ。Stripeの同一顧客・同一契約の初回請求が支払済みで、その支払額の全額を Stripe の PaymentIntent または Charge で確認できる場合に限り付与する。Stripe外で入金扱いにした記録やゼロ円の初回請求は自動付与の対象外。更新時の決済失敗には、同一契約の確認情報がある場合だけ既存の猶予を適用する。
