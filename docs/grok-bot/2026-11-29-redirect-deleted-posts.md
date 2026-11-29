# 削除記事と Search Console の URL 確認

- 確認日: 2026-11-29（Asia/Tokyo）
- 対象ブランチ: `grok-bot/redirect-deleted-posts`
- PR: https://github.com/ishibashm/portfolio/pull/1937 （未マージ）

## サイトマップの状態

2026-11-29 の本番確認では、`sitemap.xml` は sitemapindex で、実体の
`sitemap-0.xml` に 533 URL がありました。全 URL を GET した結果はすべて
200、meta robots / googlebot の noindex は 0 件、`X-Robots-Tag` はなく、
リダイレクトもありませんでした。したがって、報告された「サイトマップ内の
noindex 48 件」と「サイトマップ内の404 1件」という食い違いは今の
サイトマップには無く、すでに解消している状態です。

## 報告 URL の扱い

| URL                                           | 現在の扱い                                          | 判断                                                                                                                                                         |
| --------------------------------------------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `/blog/when-you-cannot-avoid-a-bad-direction` | 301 → `/blog/does-bad-direction-last-60-years`      | #1798 の設定を維持。内容上の後継がある。                                                                                                                     |
| `/blog/taikyoku-where-to-measure-from`        | 301 → `/blog/direction-seen-from-the-original-home` | #1798 の設定を維持。元の家を起点に方位を見る公開記事が後継。                                                                                                 |
| `/blog/year-stems-and-business-start-dates`   | 301 → `/blog/sixty-kanshi-and-history`              | 事業開始の判断そのものの後継ではないが、年干支の計算と待ち年数の読み分けを扱う削除記事に対し、公開中で年干支を扱う記事として最も近い。`/blog` には送らない。 |
| `/blog/chuyo-and-workload-allocation`         | 301 → `/blog/ten-stems-yin-yang-metaphors`          | 仕事量配分そのものの後継ではないが、陰陽の比喩を仕事や禁止へ広げない読み方を扱う記事として最も近い。`/blog` には送らない。                                   |
| `/extract`                                    | 410                                                 | 削除が確定し、後継がない。既存の `gonePaths` / middleware による410を維持し、転送しない。                                                                    |
| `/houi/area/47348`                            | 200                                                 | サイトマップ掲載を維持。市区町村コード47348は municipalityCoords.json に実在し、沖縄県島尻郡与那原町のページ。転送・410を加えない。                          |

この2 URL は `gonePaths` に含めず、`next.config.ts` の301で指定した公開記事へ送ります。

## 内部リンクとコメント

テーマ外の原稿5本から、404になる year-stems / chuyo およびその原稿同士への
リンクを除きました。必要な文意はリンクなしで残しています。公開中の記事と
`src/app`・`src/components`・`src/data/faq.json` に、対象4ブログ URL または
`/extract` へのリンクがないことをテストで確認します。過去スキャン CSV は記録として
変更していません。

off-theme 記事について、URLを知っていれば200で noindex とする古いコメントを
削除し、下書きとして直接アクセスも404になる現在の扱いに合わせました。

## 市場ページの metadata と /houi FAQ

`/relocation/market` の description と OGP から「毎晩分析」「毎晩更新」を除き、
ヘドニック回帰・分布分析・生存分析を使うこと、集計が
`LISTING_CRAWL_STOPPED_ON`（2026-09-13）時点で止まっており以降は更新していないことを記しました。
タイトルと canonical は維持しています。metadata が「毎晩」を含まない回帰テストを追加しました。

`/houi` では `HOUI_FAQ` を引き続き `FaqJsonLd` に渡し、同じ配列を「よくある質問」として
頁にも表示します。FAQPage の質問・回答と表示内容を一致させるためです。回答文は配列から描画し、
用語集も残しています。

## 確認

確認結果:

- Vitest: `legacyRedirects`、`gonePaths`、`offThemeBlog`、`searchConsoleFixes`、
  `houiStructuredData`、`listingFreshness`、`marketFrozenSeries`、`marketStats` の8ファイル、
  74テスト成功。
- 変更したTS/TSXの ESLint と全変更ファイルの Prettier が成功。
- `npx tsc --noEmit` 成功。
- Turbopack は Next.js を共有 `node_modules` の symlink 外と判定して解決できなかった。
  symlink は変更せず、同じ設定の Webpack 開発モードで通常頁を確認できた。
- ローカルの `127.0.0.1:4173` で、リダイレクトを追わず2 URL とも301および指定 Location を確認。
  `/houi` は200。
- `/houi` を390px/1280px、ライト/ダークで確認。4条件ともFAQの見出しと3問が表示され、
  横はみ出しなし。ダーク表示でFAQに白い箱は見られなかった。
  スクリーンショットは `/workspace/redirect-deleted-posts/screens/houi-390-light.png`、
  `houi-390-dark.png`、`houi-1280-light.png`、`houi-1280-dark.png`。

## Git 状態

この作業ブランチにのみコミットする。マージと push はしていない。
