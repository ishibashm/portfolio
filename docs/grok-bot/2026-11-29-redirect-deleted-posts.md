# 削除記事と Search Console の URL 確認

- 確認日: 2026-11-29（Asia/Tokyo）
- 対象ブランチ: `grok-bot/redirect-deleted-posts`
- PR: 作成前

## サイトマップの状態

2026-11-29 の本番確認では、`sitemap.xml` は sitemapindex で、実体の
`sitemap-0.xml` に 533 URL がありました。全 URL を GET した結果はすべて
200、meta robots / googlebot の noindex は 0 件、`X-Robots-Tag` はなく、
リダイレクトもありませんでした。したがって、報告された「サイトマップ内の
noindex 48 件」と「サイトマップ内の404 1件」という食い違いは今の
サイトマップには無く、すでに解消している状態です。

## 報告 URL の扱い

| URL                                           | 現在の扱い                                          | 判断                                                                                                                                        |
| --------------------------------------------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `/blog/when-you-cannot-avoid-a-bad-direction` | 301 → `/blog/does-bad-direction-last-60-years`      | #1798 の設定を維持。内容上の後継がある。                                                                                                    |
| `/blog/taikyoku-where-to-measure-from`        | 301 → `/blog/direction-seen-from-the-original-home` | #1798 の設定を維持。元の家を起点に方位を見る公開記事が後継。                                                                                |
| `/blog/year-stems-and-business-start-dates`   | 404                                                 | 年干支・干支周期の記事はあるが、事業開始年の判断を引き継ぐ公開記事はない。転送による soft 404 を避ける。下書きのまま、410にも追加しない。   |
| `/blog/chuyo-and-workload-allocation`         | 404                                                 | 仕事の集計・指標に触れる記事はあるが、中庸を用いた仕事量配分の後継ではない。転送による soft 404 を避ける。下書きのまま、410にも追加しない。 |
| `/extract`                                    | 410                                                 | 削除が確定し、後継がない。既存の `gonePaths` / middleware による410を維持し、転送しない。                                                   |
| `/houi/area/47348`                            | 200                                                 | サイトマップ掲載を維持。市区町村コード47348は municipalityCoords.json に実在し、沖縄県島尻郡与那原町のページ。転送・410を加えない。         |

残る2 URL は off-theme 下書きに含まれ、`getBlogPost` が返さないため404です。
`sixty-kanshi-and-history` や `ten-stems-yin-yang-metaphors` は関連語を扱いますが、
どちらの削除記事の内容上の後継でもないため転送先にしません。

## 内部リンクとコメント

テーマ外の原稿5本から、404になる year-stems / chuyo およびその原稿同士への
リンクを除きました。必要な文意はリンクなしで残しています。公開中の記事と
`src/app`・`src/components`・`src/data/faq.json` に、対象4ブログ URL または
`/extract` へのリンクがないことをテストで確認します。過去スキャン CSV は記録として
変更していません。

off-theme 記事について、URLを知っていれば200で noindex とする古いコメントを
削除し、下書きとして直接アクセスも404になる現在の扱いに合わせました。

## 確認

- 関連 Vitest: `legacyRedirects`、`gonePaths`、`offThemeBlog`、
  `searchConsoleFixes`、`blogContent`。5ファイル、40テストすべて成功。
- ESLint: 変更した TypeScript / TSX 5ファイルで成功。Markdown 5ファイルは
  ESLint 設定対象外のため Prettier のみ実行。
- 型チェック: `npx tsc --noEmit` 成功。
- ローカル開発サーバー（127.0.0.1 の空きポート）で、リダイレクトを
  追わずに2 URL の301と上記 Location を確認。
- ローカルの通常ページ確認は Next.js パッケージ解決エラーで500となったため
  確認できず。サーバーは停止済み。301 の応答確認には影響しない。

## Git 状態

この作業ブランチにのみコミットする。master へのマージはしていない。
push はしていない。
