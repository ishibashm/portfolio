# 物件査定を集計 JSON で動かす（2026-12-06）

本人の指示「集計で作り直して」（2026-12-06）による。PR: https://github.com/ishibashm/portfolio/pull/1970 （ブランチ `grok-bot/appraisal-aggregated`、マージは本人の「いいよ」待ち）。

## 何をしたか

- `/relocation/appraisal` の API は本番 DB の空の `property_transactions` を読んでいて、常に「成約価格がまだ取り込まれていません。」だった。旧 Oracle サーバーは停止中で戻せない（`2026-12-06-oracle-cloud-status.md`）。
- 箱で国交省 不動産情報ライブラリ（XIT001）から 2024Q1〜2026Q2 を取得（47 都道府県、1,054,257 件、2026Q3 以降は 404）、ISJ で座標補完（未解決 3,978 件）。作業ツリー `/workspace/pf-appraisal/.data/`（gitignore、コミットしない）。
- 中古マンション等・㎡単価 1 万〜500 万円・座標あり 338,477 件を、区画 0.05 度 × 築年 5 年帯 × 面積 6 帯の対数ヒストグラム（公比 1.08）に集計し `src/data/appraisalStats.json`（1.49MB、gzip 284KB、21,236 キー）にした。API は DB を読まない。
- 実装は箱の Codex CLI。

## 更新手順（新しい四半期が出たら）

```sh
cd /workspace/pf-appraisal   # または master の作業ツリー
set -a; . /home/box/.secrets/cloud-palette.env; set +a   # 値は表示しない
export TX_SQLITE_PATH=.data/property_transactions.sqlite TX_YEAR_FROM=2024 TX_YEAR_TO="$(date +%Y)" TX_TIME_BUDGET_MIN=0
npx tsx scripts/fetch_property_transactions_local.ts
npx tsx scripts/fill_property_transactions_isj_local.ts
npx tsx scripts/build_appraisal_stats.ts
```

取得は約 4 分、ISJ 約 1 分。年の起点は最新年から 3 年に合わせる。

## 確認（ローカル、2026-12-06 11:30〜11:50 JST）

70㎡・2005 年築・売出 5,000 万円。

| 地点         |  件数 | ㎡単価 p25 / 中央値 / p75  | 売出の位置    |
| ------------ | ----: | -------------------------- | ------------- |
| 名古屋市中区 | 1,282 | 44.9 / 55.7 / 67.5 万円    | 80% より高い  |
| 東京駅       | 3,518 | 143.7 / 172.8 / 201.4 万円 | 0.3% より高い |
| 京都駅       |   444 | 53.0 / 71.4 / 89.9 万円    | 50% より高い  |

JSON から独立に計算した値と API は一致。生データの分位点との差は ±0.8% 以内。390/1280px・ライト/ダークで横はみ出し・コンソールエラーなし。全テスト 7,292 件成功、`next build` 成功。

## できなくなったこと

- 個々の成約の面積・築年・位置での絞り込み（帯での近似。条件はやや広めになる）。
- 分位点は刻みで最大約 ±4% 丸まる。
- 四半期ごとの手動更新が要る（自動では増えない）。

## 気づいたこと（別件）

- `/api/geocode?q=東京駅` が札幌（43.08, 141.36）を返す。`京都駅` も 35.012, 135.768（駅より約 3km 北）。査定の起点がずれるので、ジオコーダの扱いは別に決めたい。
- #1969 と `AppraisalForm.tsx` の同じあたりを触っているので、後にマージする側で衝突解消が要る。
