# 公式LINE「毎日吉方位」の手順書

毎朝 06:37（日本時間）に、登録した人へその日の吉方位を1通送る。トークの問いかけにも答える。

このリポジトリは公開されている。秘密の値、友だちの人数、送信数、個人に関することは書かない。

## しくみ

| 役割               | 担当                                                                                 |
| ------------------ | ------------------------------------------------------------------------------------ |
| 毎朝の起動         | Cloud Scheduler のジョブ `line-daily-houi`（asia-northeast1）                        |
| 送信               | `POST /api/cron/line-daily-houi`（`src/lib/line/cronHandler.ts`）                    |
| トークへの返事     | `POST /api/line/webhook`（`src/lib/line/webhookHandler.ts`）                         |
| 古い記録の削除     | `POST /api/cron/line-retention`（GitHub Actions が毎日。配信の設定によらない）       |
| 手動の起動（予備） | GitHub Actions の `Send Daily LINE Houi (manual)`                                    |
| 秘密の値           | Secret Manager の `line-channel-secret` ほか2件（`scripts/secret_manager_map.json`） |

二重に送らないしくみは DB にある。`line_push_daily_log` の主キーが「日付・人」なので、
再試行、二重起動、手動の起動が重なっても、同じ日の2通目は送らない。
送信の途中で止まった人には、その日は送り直さない（2通届くより、1日抜けるほうを選ぶ）。

### 認証の渡し方

Scheduler は、専用のサービスアカウントの OIDC トークン（Google が署名した短命のもの）を付けて呼ぶ。
**ジョブの設定に秘密の値は入らない。**`CRON_SECRET` をヘッダーに書く方式は、ジョブの設定を見られる人に
値が見えてしまうので使わない。アプリは署名・期限・宛先・呼び出し元を確かめる
（`src/lib/line/schedulerAuth.ts`。サービスアカウント名と宛先は `src/lib/line/config.ts`）。

## 始める手順

**どの段も、運営者本人の承認を取ってから行う。**上から順に進め、確認が済むまで次へ行かない。

### 1. コードを本番に出す（マージ＝本番デプロイ）

旗は2つともオフのまま。デプロイで3件の Secret が必ず読み込まれるようになる。
読めなければデプロイが失敗し、前の版が動き続ける。確認は名前だけで行う。

```bash
gcloud run services describe portfolio-app --project=blog-471319 --region=asia-northeast1 \
  --format=json | jq -r '.spec.template.spec.containers[0].env[] | select(.valueFrom) | .name' | grep '^LINE_'
```

`LINE_CHANNEL_ACCESS_TOKEN`・`LINE_CHANNEL_SECRET`・`LINE_SUBSCRIBER_ENC_KEY` の3行が出ればよい。

### 2. サービスアカウントとジョブを作る

```bash
gcloud iam service-accounts create line-daily-scheduler \
  --project=blog-471319 --display-name="LINE daily houi scheduler"

gcloud scheduler jobs create http line-daily-houi \
  --project=blog-471319 --location=asia-northeast1 \
  --schedule="37 6 * * *" --time-zone="Asia/Tokyo" \
  --uri="https://cloud-palette.com/api/cron/line-daily-houi" --http-method=POST \
  --oidc-service-account-email="line-daily-scheduler@blog-471319.iam.gserviceaccount.com" \
  --oidc-token-audience="https://cloud-palette.com/api/cron/line-daily-houi" \
  --attempt-deadline=120s --max-retry-attempts=3 \
  --min-backoff=60s --max-backoff=300s --max-retry-duration=1800s
```

- サービスアカウントに役割は付けない。鍵（JSON）も作らない
- 実行する人には、このサービスアカウントの `roles/iam.serviceAccountUser` が要る
- 既存の `keep-warm-portfolio` には触らない

### 3. 旗がオフのまま、起動と認証を確かめる

```bash
gcloud scheduler jobs run line-daily-houi --project=blog-471319 --location=asia-northeast1
gcloud logging read \
  'resource.type="cloud_scheduler_job" AND resource.labels.job_id="line-daily-houi"' \
  --project=blog-471319 --limit=5 --format='value(timestamp,httpRequest.status,severity)'
```

- `200`：認証が通り、旗がオフなので何も送っていない。次へ進む
- `401`：サービスアカウント名か宛先が違う。直るまで進まない

### 4. トークの返事を始める

1. GitHub の Variables で `LINE_BOT_ENABLED` を `true` にし、Deploy を手動で動かす。
   このデプロイで、プライバシーポリシーとアカウントの頁の「受け付けていません」も消える
2. LINE の管理画面で Messaging API の以前の用途を確かめる（[README](README.md) の注意）
3. LINE Developers で Webhook URL を `https://cloud-palette.com/api/line/webhook` にし、「検証」が成功したら
   Webhook の利用と **Webhook の再送**をオンにする。再送が無いと、ブロックの通知を1度取りこぼしただけで
   その人の登録が残る。応答メッセージ（自動応答）はオフにする
4. 運営者のアカウントで、登録、「今日の方位」、「データ削除」、登録し直しまで試す

### 5. 毎朝の配信を始める

`LINE_DAILY_PUSH_ENABLED` を `true` にして、もう一度デプロイする。登録した日には送らないので、
最初の1通は登録の翌朝になる。翌朝、次で件数を確かめる。

```bash
gcloud logging read 'jsonPayload.event="line_daily_houi_cron"' \
  --project=blog-471319 --freshness=1d --limit=5 --format=json | jq '.[].jsonPayload'
```

## 止め方

| 場面                 | すること                                                                                                              |
| -------------------- | --------------------------------------------------------------------------------------------------------------------- |
| すぐ配信を止めたい   | `gcloud scheduler jobs pause line-daily-houi --project=blog-471319 --location=asia-northeast1`（戻すときは `resume`） |
| しばらく配信を止める | 上に加えて `LINE_DAILY_PUSH_ENABLED` を `false` にしてデプロイ                                                        |
| 機能そのものをやめる | 配信を止め、登録と記録を全部消してから、`LINE_BOT_ENABLED` を `false` にしてデプロイ                                  |

**配信を止めるだけなら `LINE_BOT_ENABLED` は切らない。**切ると、利用者が「データ削除」と送っても消せず、
ブロックの通知も受け取れないので、登録が残り続ける。古い配信の記録は、どの場合も毎日消える。

## 応答の見方

| 状態コード | 意味                                                                               | 再試行 |
| ---------- | ---------------------------------------------------------------------------------- | ------ |
| 200        | 終わった。`skipped` が `disabled` なら旗がオフ、`monthly_cap_reached` なら月の上限 | しない |
| 401        | 認証できない                                                                       | する   |
| 500 / 503  | DB の失敗 / 当月の通数を確かめられなかった（1通も送っていない）                    | する   |

## 上限と費用

- 1日5人まで、当月の実績が180通に達したら止まる。実績は LINE の API の値なので、データ削除では減らない
- LINE は無料の200通の内側。GitHub Actions は公開リポジトリなので無料
- Cloud Scheduler は請求先アカウントごとに3件まで無料で、超えると1件あたり月0.10ドル。一時停止中も数える

## 気を付けること

- `LINE_SUBSCRIBER_ENC_KEY` を変えると、登録済みの人へ送れず、照合も削除もできなくなる。変えるなら先に全登録を消す
- Secret の版を変えたら、デプロイし直すまで反映されない

根拠：[Scheduler の認証](https://docs.cloud.google.com/scheduler/docs/http-target-auth)、
[Scheduler の料金](https://cloud.google.com/scheduler/pricing)、
[再送と二重送信](https://developers.line.biz/en/docs/messaging-api/retrying-api-request/)
