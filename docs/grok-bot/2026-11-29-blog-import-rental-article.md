# 家賃分析記事の題名上書き取り込み（2026-11-29）

- 承認（2026-11-29 21:43 JST、検索回復ルーム）: 「記事いいよ」。範囲は、記事 `how-we-analyze-the-rental-market` 1本を本番の `BlogPost` に上書きすることだけ。#1938 のマージ、ほかの記事、ほかの表、本番の設定変更はこの承認に含まれない。
- 秘密の値は記録しない。

## 実行前の確認

- ワークフロー: `.github/workflows/blog-import.yml`（名前: Import blog articles into the database）。入力は `mode`（dry-run / apply）、`overwrite`（真偽）、`confirm`（上書き時は `OVERWRITE`）、`only`（slug。空なら全記事）。
- 先の dry-run（mode=dry-run, overwrite=true, confirm=OVERWRITE, only=how-we-analyze-the-rental-market）: https://github.com/ishibashm/portfolio/actions/runs/46233457661
  - 対象リビジョンは master `f5f01adb`（#1936）。ログの環境変数は `IMPORT_DRY_RUN: true`、`IMPORT_OVERWRITE: true`、`IMPORT_ONLY: how-we-analyze-the-rental-market`。
  - 「対象を 1 本に絞る」。追加 0 / 上書き 1。差は `title` と `excerpt` だけ。本文の行の差は 0。
- apply の直前も master は同じ `f5f01adb`。ファイルの題名は「家賃相場をどう出しているか — 2026年8月時点の91万件と3つの分析」。`only` はカンマも空白も含まず、この 1 slug だけであることを確認してから実行した。

## 実行

- コマンド: `gh workflow run blog-import.yml --repo ishibashm/portfolio --ref master -f mode=apply -f overwrite=true -f confirm=OVERWRITE -f only=how-we-analyze-the-rental-market`
- 実行: https://github.com/ishibashm/portfolio/actions/runs/46263967655
- 対象リビジョン: `f5f01adb828a21b229e1d27967611d31ededb771`（master。コードは変えていない）
- 開始 21:45:57 JST、完了 21:47:39 JST（ジョブ 1分37秒）。結果は success。Guard は confirm が `OVERWRITE` のため skipped。
- ログで確認した入力: `IMPORT_DRY_RUN: false`、`IMPORT_OVERWRITE: true`、`IMPORT_ONLY: how-we-analyze-the-rental-market`。
- ログの要約（秘密の値は含まない）:
  - モード: APPLY（既存も上書き） / 対象を 1 本に絞る
  - `~ how-we-analyze-the-rental-market: 上書き`
  - 追加 0 / 上書き 1 / 更新日だけ 0 / 非公開 0 / 飛ばした 0
  - DB の記事: 79 本（うち公開 58 本）。dry-run 時と同じ。
  - IndexNow HTTP 200（当該記事と `/blog` の 2 件）。取り込み自体の成功後の通知。

## 本番での表示確認

対象: https://cloud-palette.com/blog/how-we-analyze-the-rental-market

- 取り込み前（21:44:31 JST）: title / OGP / Twitter 題名は「家賃相場をどう出しているか — 91万件のデータと3つの分析」。`x-nextjs-cache: STALE`。
- 取り込み直後（21:47:55 JST）: 同じ古い題名のまま。`x-nextjs-cache: STALE`、`cache-control: s-maxage=60, stale-while-revalidate=31535940`。
  - blog-import.yml にオンデマンドの再検証（`revalidatePath` など）は無い。記事頁は `src/app/blog/[slug]/page.tsx` の `export const revalidate = 60`（`/blog` 一覧も同じ）。期限切れのあとの最初の応答は古い HTML を返しつつ、背後で再生成する。
- 再取得（21:48:26 JST）: `x-nextjs-cache: HIT`。title / `og:title` / `twitter:title` / 見出しは「家賃相場をどう出しているか — 2026年8月時点の91万件と3つの分析」。description / OGP / Twitter の要約にも「2026年8月時点の全国91万件」が出ている。古い題名は残っていない。

## この承認の外でやっていないこと

- #1938 はマージしていない。
- ほかの記事の取り込み、ほかの表への書き込み、本番の設定変更はしていない。
