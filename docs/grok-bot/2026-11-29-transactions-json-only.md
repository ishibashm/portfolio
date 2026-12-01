# 成約価格をローカル SQLite と集計 JSON に移行（2026-11-29）

## 実施内容

- 国交省 不動産情報ライブラリ API（XIT001）から、成約価格を本番 DB に書かず箱のローカル SQLite へ取得する経路を追加した（`scripts/fetch_property_transactions_local.ts`）。項目の対応は既存の `propertyTxParse.ts` を再利用している。
- 座標は ISJ の町丁目・市区町村代表点でローカル SQLite 上だけ補完した（`scripts/fill_property_transactions_isj_local.ts`）。残件の個別 geocode は行っていない。
- 購入相場・表面利回りの集計を SQLite の成約から作り、`src/data/purchaseStats.json` と `src/data/yieldStats.json` を更新した。分位点は PostgreSQL の `percentile_cont` と同じ連続補間（`src/utils/continuousPercentile.ts`）を使う。
- 地価公示（県別㎡単価中央値）と賃貸の区画集計は、この箱から本番 Postgres へ直接接続できなかった（接続はハングし、タイムアウト）。同じ定義の SELECT だけを Supabase の読み取り経路で取り、`.data/land_price_medians.json` と `.data/rental_cells.json` に置いて集計へ渡した。これらのスナップショットと SQLite 生データは `.gitignore` の `.data/` にあり、リポジトリには入れない。
- 新しい取得経路の `year_to` 既定値は実行年（`getFullYear()`）。未公表四半期は 0 件または HTTP エラーで飛ばし、年で打ち切らない。旧 import の「空欄なら去年」は、この経路では使わない。
- 個別成約事例 API（`/api/relocation/transactions`・`/api/relocation/appraisal`）と画面は、本番の `property_transactions` が空でも例外や 0 円相場として誤読されないようにした。
- 記事「土地の選び方」と購入・利回り頁の「毎晩／毎週集計」を、四半期公表後の更新という実態に合わせた。「Cloud Paletteでは」は使っていない。

## 取得・集計結果（2026-11-29、Asia/Tokyo）

取得範囲は 47 都道府県、2020 年 Q1 〜 2026 年 Q2。ローカル SQLite の生データは 2,658,270 件。ISJ で座標を埋めた件数は 2,647,986 件、未解決 10,284 件。47 県×26 四半期（1,222 組）にデータが入った。

集計に使った行は `unit_price_sqm` が 1 万円〜500 万円、`trade_price` が非空の行。

| 項目                                     | 旧 JSON（origin/master、2026-11-03/04） |     新 JSON（2026-11-29） |
| ---------------------------------------- | --------------------------------------: | ------------------------: |
| 購入 `source.rows`                       |                               2,063,003 |                 2,226,129 |
| 購入 年範囲                              |                              2020〜2025 |                2020〜2026 |
| 土地のみ件数                             |                                 450,125 |                   471,354 |
| 土地のみ ㎡単価中央値                    |                            56,522 円/㎡ |              57,143 円/㎡ |
| 宅地（土地と建物）                       |               897,454 件・164,706 円/㎡ | 974,334 件・166,667 円/㎡ |
| 中古マンション等                         |               708,845 件・450,000 円/㎡ | 773,585 件・453,333 円/㎡ |
| 購入 座標あり / 建物比率あり             |                     2,061,239 / 802,518 |       2,216,961 / 874,337 |
| 利回り 賃貸件数                          |                               1,725,412 |                   418,182 |
| 利回り 成約件数（直近 3 年・マンション） |                   398,094（2023〜2025） |     338,477（2024〜2026） |
| 利回り 区画数                            |                                   1,114 |                       391 |

購入の 2026 年分は 157,123 件、㎡単価中央値 260,000 円。地価公示との県別照合は 46 県。青森県は公示側に対象行が無く、照合列は空。

利回り区画が減っているのは、分母を 2024〜2026 年にずらしたことに加え、分子の賃貸が本番 Supabase に残っている分（座標・賃料・面積が揃った 418,182 件）だけだからである。旧 JSON の約 172 万件は旧ホスト時代の賃貸件数で、今回は再取得していない。

## 更新方法と運用

成約価格情報の公表は四半期単位。毎晩・毎週の自動更新という説明はやめた。`build-purchase-stats.yml` と `build-yield-stats.yml` は cron を外し `workflow_dispatch` のみにした。全国 API 取得は 47 県×年×四半期で、GitHub Actions の 60 分制限に収まらない可能性が高い。workflow に残した取得ステップは任意の再実行用で、今回の JSON は箱で作ったものを PR に載せている。`import-property-transactions.yml` は本番 DB への fetch / isjfill / geocode を外し、箱で取得する旨の案内だけにした。

新しい四半期が公表されたら、箱で次を実行する。SQLite は同じ id を上書きする。値は表示しない。

```sh
set -a
. /home/box/.secrets/cloud-palette.env
set +a
export TX_SQLITE_PATH=.data/property_transactions.sqlite
export TX_YEAR_FROM=2020 TX_YEAR_TO="$(date +%Y)" TX_TIME_BUDGET_MIN=0
npx tsx scripts/fetch_property_transactions_local.ts
npx tsx scripts/fill_property_transactions_isj_local.ts
# 地価・賃貸は LAND_PRICE_JSON / RENTAL_CELLS_JSON、または .data のスナップショット、
# もしくは読み取り専用の DATABASE_URL（この箱の直結はタイムアウトすることがある）
npx tsx scripts/build_purchase_stats.ts
npx tsx scripts/build_yield_stats.ts
```

`.data/` の生データとスナップショットはコミットしない。集計 JSON だけをリポジトリで管理する。

## 頁の確認

箱で `next dev` を 127.0.0.1:8765 で起動し、HTTP 200 で次を確認した（2026-11-29 15:09 頃 JST）。

- `/relocation/purchase`: 件数 2,226,129、年 2020〜2026、土地のみ 471,354、座標あり 2,216,961 が表示される。
- `/relocation/yield`: 区画 391、賃貸 418,182 件、成約 338,477 件、対象年 2024〜2026 が表示される。

## 変更による機能上の扱い

- 購入相場（`/relocation/purchase`）と表面利回り（`/relocation/yield`）の頁は、これまでどおり静的 JSON を表示する。訪問時に DB は叩かない。
- 個別の成約事例・方位別事例（`/api/relocation/transactions`）と近隣査定（`/api/relocation/appraisal`）は、引き続き本番 DB の `property_transactions` を読む。今回の取得分は本番 DB に入れないので、これらの API に新しい行は加わらない。表が空のときは「データが無い」「集計済みの相場は購入相場ページで見る」と案内し、0 円を相場として出さない。
- 地価公示の照合はスナップショットがある県だけ入る。賃貸スナップショットが無いと利回り区画は空の JSON を正常終了で出す（失敗し続ける週次ジョブにはしない）。

## ワークフローと、マージ後に承認が必要な操作

- 既存の `TX_STAGE=fetch` や本番 DB への INSERT / DDL は使っていない。
- このブランチへのコミットと PR 作成まで行う。master への push、マージ、本番 workflow の実行、blog-import、Oracle の利用、シークレットやプランの変更は行わない。
- マージそのもの、マージ後の本番デプロイの確認、GitHub Actions での全国再取得（`workflow_dispatch`）は、本人の確認（いいよ）のあとにする。ENV_FILE に既にある API キー以外の Secret 追加はこの変更では不要。
