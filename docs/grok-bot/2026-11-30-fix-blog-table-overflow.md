# ブログの表が 390px ではみ出す件（2026-11-30）

依頼: 本番 https://cloud-palette.com/blog/what-month-is-best-for-moving を幅 390px で開くと、料金表の右列がはみ出す。マージはせず、修正 PR を作って承認を待つ。時刻は Asia/Tokyo（JST）。

## 原因

ブログ本文の Markdown 表は `src/components/blog/BlogArticleBody.tsx` の共通コンポーネントで描画される。表の外側にはもともと `overflow-x-auto` の器があるが、見出しセル（`th`）に `whitespace-nowrap` と `min-w-32`（8rem）が付いていた。列名が折り返せず、列ごとに少なくとも 128px を取るため、3 列の「決める順番」表や「月 / 市区町村間移動者数（人）」の料金表では、記事列の幅（390px から余白を引いた幅）を超えて表の最小幅が広がっていた。その結果、右列が画面右に切れ、ページ全体が横にはみ出して見えた。記事本文の Markdown 側の問題ではない。

## 直し方

記事本文は変更していない。共通の `th` スタイルから `whitespace-nowrap` と `min-w-32` を外し、狭い幅では見出しが折り返せるようにした。左右の余白は 390px 向けに `px-3`、`sm` 以上で従来どおり `px-4`。既存の表の包み（`overflow-x-auto` / `max-w-full`）はそのままなので、列が多くてまだ入りきらない表は器の中で横スクロールする。見た目の色・角丸・枠は変えていない。

- 実装: `src/components/blog/BlogArticleBody.tsx`
- 回帰テスト: `__tests__/blogMobileOverflow.test.tsx`（見出しに nowrap / min-w-32 が戻らないこと）
- ブランチ: `grok-bot/fix-blog-table-overflow`（基点 `714b0cba`、作業ツリー `/workspace/cp-fix-blog-table`）
- 実装は box 上の Codex CLI（`codex exec -s workspace-write`、モデル `gpt-6-luna`）。worktree の Git ディレクトリがサンドボックスから書き込めず、コミットだけは同じ worktree から後で行った。`/workspace/pf` のブランチは切り替えていない。

## ローカル確認（http://127.0.0.1:3096、2026-11-30 21:01〜21:05 JST）

対象: 本記事、表のある他記事 2 本（`/blog/does-bad-direction-last-60-years`、`/blog/tensha-and-ichiryumanbai-for-moving-day`）。幅 390 / 1280、ライト / ダーク。

- 本記事 390: 修正前は「決める順番」表の右列「すること」と料金表の右列が見切れる。修正後は両表とも列が収まり、長い見出しは折り返す。ページ右へのはみ出しは見えない。
- 本記事 1280: 修正の前後とも表は収まり、崩れなし。
- 凶方位の記事 390: 修正前は年次の広い表が途中で見切れる。修正後は見出しが折れてより多くの列が見える（入りきらない分は従来どおり器の横スクロール）。
- 天赦日の記事: 2〜4 列の表が中心で、修正後もライト／ダーク・両幅で崩れなし。

チェック: 対象テスト 6 件、変更ファイルの eslint、`tsc --noEmit` は通過。

## スクショ

`/workspace/screens-cp25/`（修正前の本番ライトも含む）。

- 本番（修正前、ライト）: `before-prod-article-390-light.png`, `before-prod-article-1280-light.png`
- ローカル修正前: `before-local-{what-month,bad-direction,tensha}-{390,1280}-{light,dark}.png`
- ローカル修正後: `after-local-{what-month,bad-direction,tensha}-{390,1280}-{light,dark}.png`
