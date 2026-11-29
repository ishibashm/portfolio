# 方法論ページ（論文形式の指標解説・再現性公開）設計書

**対象サイト**: `cloud-palette.com`（基準: `master` `5bc6e78a`）  
**作成日**: 2026-11-29  
**版**: v1.0（設計のみ。実装はサイト制作ボット担当）  
**関連文書**:
- 全体設計書（v2）: [2026-11-29-multi-angle-analysis-platform.md](./2026-11-29-multi-angle-analysis-platform.md)
- 指標定義書（数式・変数・計算例の正本）: [2026-11-29-indicator-definitions.md](./2026-11-29-indicator-definitions.md)

> **重複回避の原則**: 各指標の数式・記号・計算例の数値の詳細は、上記の指標定義書を正本（唯一の元の文書）とする。本設計書では中身を書き写さず、サイト上の画面構成・描画方式・再現性ファイルの配布・構造化データ・導線・版管理・検証方法を定める。

---

## 1. 目的と位置づけ

### 1.1 目的（ブラックボックスにしない）

利用者（ふしぎさん）の要望「定義を詳しく書いて、ブラックボックスにしないで」「論文みたいに専用ページを作ってよい」に応えるための設計である。

本ページ群が果たす役割は次の 3 点に絞る。

1. **計算の透明化**: どの公開データをどう加工して指標を作っているかを、式と日本語の両方で隠し事なく示す。
2. **第三者による再現**: 定義ファイル（JSON）・入力と出力の CSV・参照実装コード・テスト用データを揃え、誰でも手元で同じ数字を検算できるようにする。
3. **限界の明示**: 指標が「何を測っているか」と同じ重みで「何を意味しないか（売買や予想ではないこと）」を明記する。

### 1.2 位置づけ（未査読の技術報告）

本ページ群は学術論文の作法（要旨・方法・計算例・限界・参考文献・版管理）を借りるが、**外部の専門家による査読（内容審査）を受けた論文ではない**。位置づけは **「サイト運営者が公開する技術報告（定義書）」** とし、査読済みと誤解させない表記を全ページ上部に固定表示する。

### 1.3 URL 構成の比較と決定

方法論ページを「1 ページの長文」にするか、「入口＋指標別ページ＋版つき固定 URL」に分けるかを比較する。

| 比較項目 | 案 A: 1 ページ長文（`/bunseki/methodology` のみ） | 案 B: 入口＋指標別＋版つき固定 URL（**採用**） |
| --- | --- | --- |
| **SEO（検索エンジン最適化）** | 5 指標の語句が 1 頁に混ざり焦点がぼやける。指標ごとの構造化データ（`Dataset` 等）を出し分けにくい。 | 指標ごとに固有の題名・説明・構造化データを持て、検索意図に正確に一致する。 |
| **読みやすさ** | 数式・計算例・出典が縦に長くなり、スマホで目的の指標を探しにくい。 | 入口で全体像と共通原則を示し、個別の式と検算は指標別ページで落ち着いて読める。 |
| **版の保存（パーマリンク: 永久に変わらない URL）** | 1 指標だけ改訂してもページ全体が変わり、過去の月次レポートが参照した旧版を残しにくい。 | 指標単位で版つき URL（例 `/v1.0`）を凍結でき、第 2 段で `CP-ANX-W` だけ `v1.1` になっても他指標に影響しない。 |
| **表示の軽さ** | 全指標の数式と表が 1 画面に集中し、DOM（画面要素）が重くなる。 | 1 ページあたりの要素数が抑えられ、スマホでも軽く開ける。 |

**決定**: **案 B を採用する。** 公開 URL は以下の 4 層で統一する。指標 ID は小文字英数字とハイフンを使う（大文字アクセスは 301 で小文字へ正規化）。

| 役割 | URL 設計 | 例 |
| --- | --- | --- |
| **入口（総論・一覧）** | `/bunseki/methodology` | 全指標の地図、共通原則（頻度分離・丸め・乱数・非因果）、全体履歴 |
| **指標別詳細（最新版）** | `/bunseki/methodology/{指標ID}` | `/bunseki/methodology/cp-anx-w`（`cp-anx-m`, `cp-cot`, `cp-spi`, `cp-cal-diff`） |
| **版つき固定 URL** | `/bunseki/methodology/{指標ID}/v{major}.{minor}` | `/bunseki/methodology/cp-anx-w/v1.0` |
| **最新版転送口** | `/bunseki/methodology/{指標ID}/latest` | 307（一時的リダイレクト）で該当指標の最新版ページへ転送 |

---

## 2. 論文のような章立て

### 2.1 未査読であることの正直な明記

すべての方法論ページのタイトル直下（メタ情報帯）に、次の定型文を常時表示する。

> 「本文書は外部の専門家による査読を受けた学術論文ではありません。サイト運営者が計算手順と限界を隠さず公開し、誰でも検算できるように論文形式で記した**技術報告（定義書）**です。」

### 2.2 入口ページと指標別詳細ページの章立て

- **入口ページ（`/bunseki/methodology`）**:
  1. 要旨と位置づけ（未査読の技術報告である旨・VIX 非該当注記）
  2. 背景と目的（ブラックボックスにしない方針・頻度分離の原則）
  3. 公開している指標の一覧（5 指標カード → 各詳細ページへ）
  4. 全指標に共通する計算ルール（等重み、丸め規則、欠損扱い、遡及改訂、固定シード乱数 `SplitMix64`）
  5. データ源と利用規約の総覧（規約「○」のみ採用、不採用の理由）
  6. 全体の変更履歴
  7. 共通の参考文献・引用のしかた
- **指標別詳細ページ（`/bunseki/methodology/{指標ID}` および `/v1.0`）**: 次の **10 章固定構成** にする。

| 章 | 画面の見出し例（`CP-ANX-W` の例） | 固定アンカー `id` | 参照する定義書の節（正本リンク先） | 画面に出す文言の方針 |
| --- | --- | --- | --- | --- |
| 1. 要旨 | 要旨（この指標の要点） | `#abstract` | 各指標の冒頭要約 | 3〜5 行の短文。何を何の頻度で測るか、VIX でない旨、現行版番号を最初に置く。 |
| 2. 背景と目的 | 背景と目的（なぜこの定義にしたか） | `#background` | 設計意図・等重みの理由 | 「本物の VIX は無償再配信できない」「後付けの重み調整を避けるため等重みに固定」を平易に書く。 |
| 3. データ | 使用するデータ（出典・規約・取得日） | `#data` | 入力データ仕様・欠損基準 | 公式名・契約コード・更新頻度・規約区分・取得日・加工表記を表で示す。欠損時に 0 埋めや前値補完をしない旨を明記。 |
| 4. 方法 | 計算の方法（定義式と言葉の説明） | `#method` | 定義式・計算窓・丸め・乱数仕様 | 数式ブロックの下に必ず言葉の説明と記号表を置く。専門用語は初出時に一言で補う。 |
| 5. 計算例 | 実データによる計算例（手計算の検算） | `#example` | 計算例（実データ／教材例） | 手順を 1 行ずつ追い、途中の数値と最終表示値を示す。`CP-ANX-M` の消費者態度指数は **「仮値」**、`CP-CAL-DIFF` は **「教材用の合成データ（実データではない）」** と明確に枠で注記する。 |
| 6. 結果の読み方 | 数値の読み方（範囲と基準） | `#reading` | 値域・基準線・区分定義 | 「0〜100 の位置」「100 が基準」などの意味だけを書く。良い・悪い・強気・弱気といった評価語を入れない。 |
| 7. 限界 | 限界（この指標が意味しないこと） | `#limits` | 意味しないこと・統計的限界 | 箇条書きで明示（将来の予想ではない／売買の判断に使えない／因果を示さない／本物の VIX ではない／占いの当たり外れを示さない）。 |
| 8. 変更履歴 | 定義の変更履歴と改訂の扱い | `#changelog` | 版管理・遡及改訂ルール | 版番号・適用日・変更理由・旧版との差の目安を表にする。公的統計の年次改訂時は確定値を黙って書き換えない運用も併記。 |
| 9. 参考文献 | 参考文献 | `#references` | 参考文献一覧 | 実在が確認された文献のみ載せる。全文未確認の動機づけ文献には「動機づけ参照（全文未確認）」と正直に添える。 |
| 10. 引用と再現 | 引用のしかたと再現用ファイル | `#citation` | 参照実装・テストベクトル対応 | 日本語引用例と BibTeX（文献管理用の書式）のコピー欄、および定義 JSON・CSV・参照コード・チェックサムのダウンロード欄を置く。 |

### 2.3 アクセシビリティ（誰もが読みやすく操作できる設計）

- **目次（TOC）**: 既存ブログ（`src/lib/blogToc.ts`）に倣い、`<nav aria-label="目次">` を用意する。PC（`lg` 以上）は右列に追従配置（`lg:sticky lg:top-8`）、スマホ幅はページ冒頭に折りたたみ（`<details>`）で置く。
- **固定アンカー**: 各章の `h2` には日本語見出しを書き換えても壊れない固定の英字 `id`（上表の `#abstract` 等）と `scroll-mt-6` を付ける。見出し横に節リンクコピーボタン（`aria-label="この節のリンクをコピー"`）を添える。
- **見出し階層と領域**: `h1` は 1 つだけとし、`h1` → `h2` → `h3` の順を飛ばさない。各章は `<section aria-labelledby="...">` で区切る。
- **図表の代替テキスト**: 図には `<figure>`・`<figcaption>` と具体的な `alt`（SVG は `role="img"` と `aria-labelledby`）を付ける。表には `<caption>` と `<th scope="col">` / `<th scope="row">` を必ず入れる。
- **ページ幅の規則**: `CLAUDE.md` に従い、外側の器は全画面共通の `max-w-[1700px]` とする。PC では「本文 `minmax(0, 1fr)` ＋ 右サイド `300px`」の 2 段組にして行が長くなりすぎないようにする。

---

## 3. 数式の見せ方

**前提**: `package.json` に入っている `katex`（`0.19.1`）だけを使い、**新しい依存パッケージ（`remark-math` 等）は一切追加しない**。

### 3.1 サーバー側描画とクライアント側描画の比較と決定

| 比較項目 | 案 1: サーバー側 `katex.renderToString`（**採用**） | 案 2: 既存の `MathFormula.tsx`（`"use client"` + `next/dynamic`） |
| --- | --- | --- |
| **クライアント JS 増加** | **0 KB**（ブラウザへ KaTeX 本体を送らない） | **約 460 KB（gzip 126 KB）** を数式ページ表示のたびに読み込み・解析 |
| **初期表示と検索性** | SSR（サーバー側で HTML を作ること）で最初から数式 HTML と MathML が届く。JS 無効環境やクローラでも読める。 | クライアントの JS 実行まで数式が出ず、遅いスマホで待ち時間やレイアウトずれが起きやすい。 |
| **既存部品への影響** | 新規 Server Component（`ServerMath.tsx`）を追加するだけで、ホーム画面の既存部品に触れない。 | 既存部品を流用できるが、LaTeX ソース表示やブロック数式向け拡張が混ざる。 |
| **依存追加** | 不要（既存の `katex` をそのまま使用） | 不要 |

**決定**: **案 1（サーバー側 `katex.renderToString`）を採用する。** 専用の Server Component `src/components/bunseki/ServerMath.tsx` と、数式・言葉説明・記号表を一体で包む `src/components/bunseki/FormulaBlock.tsx` を新設する。既存の `src/components/MathFormula.tsx` は変更しない。

### 3.2 KaTeX CSS の閉じ込め方法

- `src/app/layout.tsx` や `src/app/globals.css` には **絶対に `katex.min.css` を import しない**（数式のないページへ CSS が配られるのを防ぐ）。
- `src/app/bunseki/methodology/layout.tsx`（または `ServerMath.tsx`）の中だけで `import "katex/dist/katex.min.css";` を行う。Next.js App Router のルート別 CSS 分割により、スタイルと数式フォント宣言は `/bunseki/methodology/**` 配下だけに限定される。

### 3.3 音声読み上げ（MathML）・言葉の説明・LaTeX ソース・エラー耐性

- **MathML 出力**: `katex.renderToString` のオプションに `output: "htmlAndMathml"` と `trust: false`（安全のため外部リンクや危険なマクロを禁止）を指定する。これにより見た目用の `.katex-html`（`aria-hidden="true"`）と、スクリーンリーダー（画面読み上げソフト）向けの `.katex-mathml`（`<math>` 要素）が同時に出力される。
- **エラー耐性の二段構え**:
  - 自動テストおよび定義検証時は `throwOnError: true` / `strict: "error"` で実行し、LaTeX（数式記述記法）の誤りをビルド前に必ず止める。
  - 画面描画時は `try / catch` で包み、万一想定外の入力で失敗してもページ全体が 500 エラーで落ちないようにし、生の LaTeX 文字列を等幅フォントで安全に表示する。
- **言葉の説明の必須化（式を読めない人向け）**:
  - `FormulaBlock` の型定義で `plainExplanation: string`（言葉での説明）と `symbols: ReadonlyArray<{ symbol: string; label: string }>`（記号の対応表）を必須引数にする。数式だけを裸で置けない仕組みにする。
- **LaTeX ソースの表示とコピー**:
  - `FormulaBlock` 下部に極小の Client Component（`FormulaSourceToggle.tsx`、KaTeX は import しないため 1 KB 未満）を置く。「LaTeX を見る」を押すと元の式が `<pre><code>` で開き、「コピー」ボタンでクリップボードへ複写できる。コピー完了時は `aria-live="polite"` で音声にも知らせる。

### 3.4 ダークモードとスマホ幅の横スクロール

- **ダークモード**: サイトの `globals.css`（`@custom-variant dark (&:where(.dark, .dark *));`）に合わせる。KaTeX は親要素の `color` を引き継ぐため、数式枠を「ライト: 白背景・濃い紺文字（`#0f172a`）」「ダーク: 濃い紺灰背景（`dark:bg-slate-900/90`）・明るい文字（`dark:text-slate-100`）」とし、ライト・ダーク両方で **WCAG AA**（アクセシビリティの視認性基準: コントラスト比 4.5:1 以上）を満たす。
- **スマホ幅の横スクロール**:
  - 外側の親コンテナすべてに `min-w-0` を付ける（Flex / Grid の子要素がはみ出すのを防ぐ）。
  - 数式表示部だけに `overflow-x-auto max-w-full py-2` と `tabIndex={0}`・`role="region"`・`aria-label="数式（横にスクロールできます）"` を付け、キーボード操作でも長い数式を枠内で横スクロールできるようにする。

---

## 4. 再現性の部品

第三者がページ上の数値とまったく同じ結果を手元で作り直せるよう、4 種類の成果物を版ごとの静的ディレクトリ（`public/bunseki/v1.0/`）へ配置する。

### 4.1 定義ファイル（JSON）

指標の仕様を機械がそのまま読める形に固定したファイルである。ページ上部の仕様表・テスト・参照実装が同じ値を参照できるようにする。

- **主な項目**:
  - `indicatorId`（例 `"CP-ANX-W"`）、`version`（`"v1.0"`）、`publishedAt`（ISO 8601 日付）
  - `cadence`（`"weekly"` / `"monthly"` / `"daily"` / `"rolling-365d"`）
  - `window`（`size`, `unit`, `inclusive: true`）
  - `inputs`（データ源名、系列・契約コード、公式 URL、規約名、加工区分）
  - `formulaLatex`（主式と補助式の配列）、`weights`（等重み `1/3` 等とその根拠）
  - `missingPolicy`（欠損時の扱い。0 埋め・前値補完禁止の明示）
  - `rounding`（`internal: "ieee754-float64"`, `displayDecimals: 1`, `displayMode: "half-up"`, `storageRounded: false`, `testTolerance: 1e-9`）
  - `rng`（`CP-CAL-DIFF` のみ: `"SplitMix64"`, `seedRule: "sha256-first-8bytes-big-endian"`, `permutations: 2000`, `bootstrap: 2000`, `blockLength: 7`）
  - `files`（対応する CSV・参照実装・テストベクトルへの相対パス）

### 4.2 入力と出力の CSV と `SOURCES.md`

- **公開してよい範囲の厳守**: 規約判定が「○」のデータ源（CFTC: public domain、内閣府・e-Stat: 公共データ利用規約第 1.0 版 / PDL1.0、Wikimedia・Wikidata: CC0 1.0。第 2 段で FRB H.10・財務省 国債金利を追加）のみを含める。規約「×」「△」「未確認」のデータは 1 行も入れない。
- **更新頻度ごとの分離**: 週次（`cp-anx-w`・`cp-cot`）、月次（`cp-anx-m`）、日次（`cp-spi`）を必ず別ファイルに分ける。1 つの CSV に異なる頻度を混ぜない。
- **CSV の書式規則**:
  - 文字コードは **UTF-8（BOM なし）**、改行は LF、RFC 4180（CSV の標準規格）準拠。
  - 日付は `YYYY-MM-DD`（月次は `YYYY-MM`）。数値は保存時に丸めず倍精度のまま出力する。欠損は空文字 `""` とし、`0` 埋めしない。
  - `CP-SPI` は 385 件の対応スポット一覧（`cp-spi-spots.csv`）と日次出力（`cp-spi-outputs.csv`）を置き、記事別日次閲覧数の大規模データが必要な場合は月次分割アーカイブとして提供する。
  - `CP-CAL-DIFF` の教材用合成データはファイル名に `-synthetic-example` を付け、実データ CSV と明確に分ける。
- **`SOURCES.md` の同梱**: 版ディレクトリ直下に `SOURCES.md` を必ず置き、全データ源の① 正式名、② 公式 URL、③ 規約・ライセンス、④ 取得日時（JST / UTC）、⑤ 「加工して作成」の表記、⑥ e-Stat API 指定クレジット（使用時）、⑦ CFTC・FRB の印章・ロゴ不使用注記をまとめる。

### 4.3 参照実装（オープンコード）と言語の決め方

- **置き場所**:
  - リポジトリ内の正本: `scripts/bunseki/reference/`（既存の `ref/` にある `cp_anx.py`, `cp_anx_m.py`, `cp_spi.py`, `cp_cal.py` をもとに指標別モジュールとして整備）。
  - サイト配信用の凍結写し: `public/bunseki/v1.0/reference/` にコピーし、方法論ページから直接ダウンロード・閲覧できるようにする（リポジトリ本体が非公開の間もサイト上から確実にコードを読めるようにするため）。将来、公開 GitHub リポジトリを用意した場合はタグ付きリンクも併記する。
- **Python と TypeScript のどちらを正とするか（設計推奨案）**:
  - **数理の参照実装の正 = Python**（標準ライブラリと最小限の依存で数式と 1 対 1 に対応させ、統計・分析の読者が手元で検証しやすくする）。
  - **サイト本番の実行実装 = TypeScript**（`src/lib/bunseki/`。Next.js と既存暦エンジン `ephemerisEngine.ts` / `lunar.ts` に直結して定期集計を動かす）。
  - **2 言語の一致保証**: 共通のテスト用ベクトル（JSON）を **Python と TypeScript の両方**で実行するテストを CI（自動検査）に組み込み、全出力の差が許容誤差 `1e-9` 以内であることを毎回検証する。`SplitMix64` の 64 ビット符号なし整数演算は、TypeScript 側で `BigInt`（任意精度整数）を使い Python と 1 ビットも違わない乱数列を保証する。
  - ※運用コストを優先して TypeScript のみに統一する案もあるため、13 節の未決事項でふしぎさんに最終確認する。

### 4.4 テスト用ベクトル（入力 → 期待出力）

定義書の計算例と同じ入力と期待出力を JSON（`public/bunseki/v1.0/vectors/{指標ID}-vectors.json`）で公開する。確認済み事実（`facts3.md`）に基づき、各指標に次の検証ケースを収録する。

- **`cp-anx-w-vectors.json`**: 2026-11-17 基準日の 3 契約（156 週窓、`score = 79.166667`、表示 `79.2`）、直近 6 週推移、教材用 8 週窓（VIX 先物 `p = 93.75`）、境界ケース（総建玉 `0` → `null`、1 契約欠損 → `pending`）。
- **`cp-anx-m-vectors.json`**: 2026-10 景気ウォッチャー現状 `46.5`（`q = 66.67`）・先行き `46.4`（`q = 81.67`）＋消費者態度指数仮値 `55.0` の合算例（`67.78`、`"isPlaceholderInput": true` を明記）、消費者態度指数 2026 年 3〜9 月実値の 7 か月教材例（`35.4` → `q = 21.43`）、境界ケース（1 系列欠損 → `pending`）。
- **`cp-spi-vectors.json`**: 2026-11-27（平日、`A = 2.8429`, `B = 2.8773` → `96.6`）を含む直近 7 日（勤労感謝の日 `11-23` の祝日区分を含む）、集合 S = 385 件・取得 383 件（カバー率 99.5%）、境界ケース（カバー率 90% 未満で欠損）。
- **`cp-cal-diff-vectors.json`**: 教材用合成データ（`SplitMix64`、シード `SHA-256("example-synthetic-v1.0")` 先頭 8 バイト、区分 A `n = 30, g = 0.994, p = 0.0005, CI = [0.638, 1.411], q = 0.0010`、区分 B `n = 61, g = -0.044, p = 0.8691`）、境界ケース（`n < 5` で「標本不足」）。

### 4.5 ディレクトリ構成・ファイル名規則・SHA-256・不変運用

ファイル名はすべて小文字英数字とハイフン（Python ファイルのみ慣習に従いアンダースコア）とし、スペースや日本語を使わない。

```text
public/bunseki/v1.0/
├── manifest.json                         # 版の目録・公開日・全ファイル一覧
├── SOURCES.md                            # 全データ源の出典・規約・取得日・加工表記
├── SHA256SUMS.txt                        # 全公開ファイルの SHA-256 チェックサム
├── definitions/
│   ├── cp-anx-w.json
│   ├── cp-anx-m.json
│   ├── cp-cot.json
│   ├── cp-spi.json
│   └── cp-cal-diff.json
├── vectors/
│   ├── cp-anx-w-vectors.json
│   ├── cp-anx-m-vectors.json
│   ├── cp-spi-vectors.json
│   └── cp-cal-diff-vectors.json
├── reference/
│   ├── cp_anx_w.py
│   ├── cp_anx_m.py
│   ├── cp_spi.py
│   └── cp_cal_diff.py
└── data/
    ├── cp-anx-w-inputs.csv
    ├── cp-anx-w-outputs.csv
    ├── cp-anx-m-inputs.csv
    ├── cp-anx-m-outputs.csv
    ├── cp-spi-spots.csv
    ├── cp-spi-outputs.csv
    ├── cp-cal-diff-outputs.csv
    └── cp-cal-diff-synthetic-example.csv
```

- **チェックサム（SHA-256: ファイルが 1 文字でも変わっていないか確かめる指紋のような値）**: `SHA256SUMS.txt` を標準の `sha256sum -c` でそのまま検証できる形式で生成し、ページのダウンロード欄にも各ファイルの先頭 12 桁と全文表示を載せる。
- **確定済み月次レポートの不変運用**: 景気ウォッチャー調査は毎年 2 月、消費動向調査は毎年 3 月に季節調整値が遡って改訂され、CFTC も直近 4 週で訂正が入りうる。**確定済みの月次レポートの値と凍結済み CSV は黙って書き換えない。** 改訂が出た場合は「改訂後の再計算値」を別列で併記し、改訂履歴に日付・理由・差分を記録する。

### 4.6 ライセンス（ふしぎさんの決定が必須）

現在リポジトリに `LICENSE` ファイルは無い。公開前に次の 3 区分ごとの利用許諾を決める必要がある（**最終決定はふしぎさんに仰ぐ。詳細は 13 節の未決事項**）。

| 区分 | 候補（推奨を先頭） | 考え方 |
| --- | --- | --- |
| **参照実装コード** | **MIT License**（または Apache-2.0） | 著作権表示だけで誰でも検算・再利用できる最も簡潔なオープンライセンス。 |
| **文章・定義 JSON・図表** | **CC BY 4.0**（または現行 `/terms` 第 2 条） | 出典明記を条件に共有・引用・翻訳を許す。AI 検索の引用方針とも親和性が高い。 |
| **入力・出力 CSV（データ）** | **各一次データ源の規約に従う** | CFTC・FRB は public domain、内閣府・財務省・e-Stat は PDL1.0、Wikimedia・Wikidata は CC0 1.0。加工・出典表示義務を `SOURCES.md` に明記。 |

---

## 5. 構造化データ（JSON-LD）

JSON-LD（検索エンジンや AI にページの意味を伝える構造化データ）は、既存の `src/components/JsonLd.tsx` を拡張して出力する。

### 5.1 `ScholarlyArticle` を使わない理由

schema.org の `ScholarlyArticle` は学術誌・学会などで公表される査読付き学術論文を指す型として扱われる。本ページ群は外部査読を経ていない「サイト運営の技術報告」であり、`ScholarlyArticle` を付けると**査読済み論文であると誤認させるおそれがある**。よって `ScholarlyArticle` は一切使わず、技術仕様・解説記事を表す **`TechArticle`** を採用する。

### 5.2 ページ種ごとの型の割り当て

| ページ種 | 出力する schema.org の型 | 備考 |
| --- | --- | --- |
| **方法論入口** (`/bunseki/methodology`) | `TechArticle`, `DefinedTermSet`（＋各指標の `DefinedTerm`）, `BreadcrumbList`, 条件付き `FAQPage` | `FAQPage` は本文中に実在する問答が 2 組以上ある場合のみ出力（既存 `hasEnoughFaq` 規則に準拠）。 |
| **指標詳細** (`/bunseki/methodology/{指標ID}`) および **版つき固定** (`/v1.0`) | `TechArticle`, `Dataset`, `SoftwareSourceCode`（第 2 段以降）, `BreadcrumbList` | ページに実際に表示されている情報だけを載せる。 |

- **著者・発行者の規則**: `author`・`publisher`・`creator` はすべて `{ "@id": "https://cloud-palette.com/#organization" }`（組織）とする。**案内役「しるべ」を著者にしない。**

### 5.3 主なプロパティ設計

| 型 | 主なプロパティと値の方針 |
| --- | --- |
| **`TechArticle`** | `headline`（ページ見出し）、`name`、`description`、`version`（例 `"1.0"`）、`inLanguage: "ja"`、`url`、`mainEntityOfPage`、`datePublished`、`dateModified`、`author` / `publisher`（`#organization`）、`isAccessibleForFree: true`、`citation`（参考文献の書誌・URL 配列）、`isBasedOn`（一次データ源 URL 配列）、`license`（決定後ライセンス URL。未決時は `/terms`）。 |
| **`Dataset`** | `name`、`alternateName`（指標 ID）、`identifier`（例 `"CP-ANX-W-v1.0"`）、`version`、`description`、`url`、`datePublished`、`dateModified`、`inLanguage: "ja"`、`isAccessibleForFree: true`、`creator` / `publisher`（`#organization`）、`license`（`/terms` または決定後ライセンス URL）、`measurementTechnique`（加工・算出手順の要約）、`variableMeasured`（計測変数の配列）、`temporalCoverage`（例 `"2023-11-28/.."`）、`citation`（一次統計 URL 配列）、`distribution`（`DataDownload` の配列: 定義 JSON・CSV・チェックサムの `contentUrl` と `encodingFormat`）。 |
| **`SoftwareSourceCode`** | `name`、`description`、`version`、`programmingLanguage`（`"Python"` / `"TypeScript"`）、`runtimePlatform`、`url`、`codeRepository`（公開リポジトリ決定時）、`author` / `publisher`（`#organization`）、`datePublished`、`dateModified`、`license`（決定後ライセンス URL）、`isBasedOn`（対応する指標詳細ページの URL）。 |
| **`DefinedTermSet`** | 既存の `DefinedTermSetJsonLd` を利用。5 指標の名称・指標 ID・1 文定義を語単位で出力し、AI 検索が定義を取り違えないようにする。 |
| **`BreadcrumbList`** | 既存の `BreadcrumbJsonLd` を利用。画面のパンくずリストと階層・文言を 100% 一致させる。 |

### 5.4 既存 `src/components/JsonLd.tsx` への追加・拡張案

既存の `Script` 安全エスケープ部品（`<` を `\u003c` へ置換）をそのまま共用する。

1. **`TechArticleJsonLd`（新規追加）**: 上表の `TechArticle` プロパティを受け取り JSON-LD を出力する関数。
2. **`SoftwareSourceCodeJsonLd`（新規追加）**: 上表の `SoftwareSourceCode` プロパティを受け取り JSON-LD を出力する関数。
3. **`DatasetJsonLd`（後方互換の拡張）**: 現行の `DatasetJsonLd` は住宅・土地統計調査の `measurementTechnique` と `citation` を固定値で持っている。既存呼び出し元を壊さないよう、省略時は現行値を維持しつつ、`identifier` / `version` / `license` / `measurementTechnique` / `variableMeasured` / `temporalCoverage` / `citation` / `distribution` / `datePublished` を任意 props で渡せるように拡張する。

---

## 6. 導線と引用のしかた

`CLAUDE.md` の原則「ページどうしの導線は往復にする」に従い、行き止まりを作らない。

### 6.1 サイト内導線とクローラ向けファイル

| 起点・媒体 | 行き先と文言 | 戻り導線・連動仕様 |
| --- | --- | --- |
| **ヘッダー／サイドバー「たしかめる」群** | `src/lib/siteStructure.ts` の `CORE_ROUTES`（`group: "verify"`）に `/bunseki` を登録。方法論への入口リンクを `/bunseki` 上部タブおよび必要に応じ同群へ配置。 | `activeNavHref` の最長一致により `/bunseki/methodology/**` 閲覧中も正しく点灯する。 |
| **ダッシュボード（`/bunseki`）** | 各ものさしカード・関心指数カード・ヒートマップに **「定義を見る（v1.0）」** リンクを置き、対応する `/bunseki/methodology/{指標ID}` へ直結。 | 各指標詳細ページ上部に「ダッシュボードで最新の値を見る（`/bunseki`）」を置く。 |
| **月次レポート（`/bunseki/report/YYYY-MM`）** | 確定値表および末尾に **「定義版 v1.0」** リンクを置き、**その月の集計で使った版の固定 URL**（`/bunseki/methodology/{指標ID}/v1.0`）へつなぐ。 | 版つき固定ページ下部から「この版を使った月次レポート一覧（`/bunseki/report`）」へ戻れる。 |
| **検証計画（`/kensho`）** | 検証原則・統計手法の節から `/bunseki/methodology` へリンク。 | 方法論入口の「背景と目的」から `/kensho` へ相互リンク。 |
| **既存ブログ 3 本** | `/blog/is-there-statistical-evidence-for-houi`、`/blog/why-bad-directions-feel-frightening`、`/blog/what-this-tool-can-and-cannot-decide` の関連欄から `/bunseki/methodology` へリンク。 | 方法論ページの「背景」「限界」から上記 3 本へ固定リンクを置く。 |
| **パンくずリスト** | `ホーム` ＞ `多角的な分析` ＞ `方法論` ＞ `{指標名}` [＞ `v1.0`] | 見た目と `BreadcrumbJsonLd` を同一データから生成する。 |
| **サイトマップ（`next-sitemap.config.js`）** | `/bunseki/methodology` と各指標の最新版 `/bunseki/methodology/{指標ID}` を掲載。`lastmod` は実際の定義改訂日だけを入れる（`autoLastmod: false` 厳守）。 | `noindex` にする旧版 URL は `exclude` へ入れ、サイトマップと矛盾させない。 |
| **`src/app/robots.ts`** | `/bunseki/methodology` 配下を巡回許可。旧版に `noindex` を付ける場合も `robots.txt` では塞がない（クローラに `noindex` を読ませるため）。 | `public/bunseki/v1.0/**` の静的ファイルも巡回・取得可能にする。 |
| **`llms.txt` / `llms-full.txt`** | 「たしかめる」節と引用指針に `/bunseki/methodology`、各指標詳細 URL、定義 JSON の URL、および「未査読の技術報告・VIX でない旨・売買助言でない旨」を追記。 | AI クローラが式と限界を誤読せずに引用できるようにする。 |

### 6.2 引用のしかた（コピー機能つき）

DOI（学術論文に付く永続的な文献番号）は未取得のため、**運営者・題名・版番号・版つき固定 URL・参照日** の 5 点を揃える形式を案内する。画面にはワンクリックでコピーできる 2 形式を置く。

- **日本語の引用例**:
  > Cloud Palette 運営（2026）.「週の不安のものさし（CP-ANX-W）定義と計算方法（v1.0）」. 技術報告（未査読）, https://cloud-palette.com/bunseki/methodology/cp-anx-w/v1.0 （参照日: 2026-11-29）.
- **BibTeX（論文執筆用の文献データ形式。査読誌でないため `@article` ではなく `@techreport` を使う）**:
  ```bibtex
  @techreport{cloudpalette_cp_anx_w_v1_0,
    author      = {{Cloud Palette}},
    title       = {週の不安のものさし（CP-ANX-W）定義と計算方法},
    institution = {Cloud Palette},
    type        = {技術報告（未査読）},
    number      = {CP-ANX-W v1.0},
    year        = {2026},
    month       = {11},
    url         = {https://cloud-palette.com/bunseki/methodology/cp-anx-w/v1.0},
    note        = {参照日: 2026-11-29}
  }
  ```

---

## 7. 版つきの固定 URL と変更履歴の運用

### 7.1 版番号とパーマリンク（固定 URL）の規則

- **版番号**: `v{major}.{minor}` 形式とする（セマンティックバージョニングの簡略版）。
  - `minor` 上げ（例 `v1.0` → `v1.1`）: 入力系列の追加（第 2 段の FRB H.10 追加など）や欠損条件の明確化。
  - `major` 上げ（例 `v1.0` → `v2.0`）: 計算式や計算窓の抜本的な変更。
- **旧版の残し方**:
  - 一度公開した版つき URL（例 `/bunseki/methodology/cp-anx-w/v1.0`）は、新版が出ても **削除せず永久に HTTP 200 で残す**。計算結果が変わる書き換えは行わない（誤字修正など数値に影響しない訂正のみ、ページ末尾の正誤表に追記する）。
  - 旧版ページ上部には紺枠の案内バナーを固定表示する: 「このページは旧版（v1.0）の固定記録です。現在の最新版（v1.1）は `/bunseki/methodology/cp-anx-w` をご覧ください。」
  - 版を上げた直後から **最低 3 か月間** は、ダッシュボード・月次レポートで旧版と新版の数値を併記し、方法論ページにも「同一期間における旧版と新版の差の目安」を載せる。

### 7.2 `/latest` のリダイレクトと `canonical`・`noindex` の扱い

- **`/latest` のリダイレクト**:
  - `/bunseki/methodology/{指標ID}/latest` へのアクセスは、**HTTP 307（一時的リダイレクト）** で最新版 `/bunseki/methodology/{指標ID}` へ送る。
  - **301（恒久リダイレクト）は使わない。** ブラウザや検索エンジンが旧版への転送を強くキャッシュし、改訂後も切り替わらない事故を防ぐためである。
- **`canonical`（検索エンジンに伝える正規 URL）と `index` / `noindex`**:

| URL の状態 | `robots`（`siteStructure.ts` 定数） | `canonical` | `sitemap.xml` | 狙い |
| --- | --- | --- | --- | --- |
| **最新版** (`/bunseki/methodology/{指標ID}`) | `INDEXED_ROBOTS`（`max-image-preview: large` 維持） | 自己 canonical | 掲載 | 検索の唯一の正規入口とする。 |
| **現行版と同一の固定 URL**（例: v1.0 が現行の間における `/v1.0`） | `NOINDEX_ROBOTS` | 最新版（`/{指標ID}`）または自己 | 非掲載 | 最新版との完全重複による検索評価の分散を防ぐ。 |
| **旧版になった固定 URL**（例: v1.1 公開後の `/v1.0`） | **推奨: `NOINDEX_ROBOTS`**（未決事項 13 節で確認） | 自己 canonical | 非掲載 | 検索結果に古い式が混ざって誤認されるのを防ぎつつ、月次レポートや外部引用からの直接アクセス（200）と版識別を維持する。 |

### 7.3 変更履歴の表（必須 7 列）

入口ページ（全体履歴）と各指標ページ（個別履歴）に共通の表を置く。

| 版 | 適用開始日 | 区分 | 変更内容 | 変更理由 | 旧版との差の目安 | 固定 URL |
| --- | --- | --- | --- | --- | --- | --- |
| `v1.0` | 2026-11-29 | 新規公開 | 初期定義（CFTC 3 契約、156 週窓、等重み）を公開 | 公開データのみで検算可能な週次指標を固定するため | — | `/bunseki/methodology/cp-anx-w/v1.0` |

---

## 8. サイト共通の見せ方と言葉

全体設計書（v2）7 章およびサイト共通方針を、方法論ページの細部まで徹底する。

1. **「占いは目安」と「実測値」の区別**:
   - 伝統暦・九星気学の区分を説明する枠は **金の破線枠・淡い金背景（`--theme-gold-soft`）** にラベル `暦の目安（伝統暦・占い）` を付ける。
   - 公的統計・Wikimedia の実測値を説明する枠は **紺または標準実線枠・白地（`--wg-surface`）** にラベル `公開データの実測` を付ける。
   - ものさし入力外の日次記録は淡い地色（`--theme-subtle`）で枠を分ける。
2. **本物の VIX ではないことの常時表示**:
   - 入口ページおよび `CP-ANX-W` / `CP-ANX-M` の全ページ上部に次を固定表示し、Cboe VIX 公式ページへの外部リンクを添える。
     > 「これは VIX（恐怖指数）そのものではありません。公開データから作った別の指標です。」
3. **投資助言に当たらない線引き（金融商品取引法）**:
   - **金融商品取引法 第 28 条第 3 項**（投資助言・代理業の登録制）および **同法 第 2 条第 8 項第 11 号**（投資顧問契約の定義）を踏まえ、① 完全無料・会員登録不要で不特定多数に同一画面を出す、② 個別銘柄・個別金融商品に一切触れない、③ 値動き・金利の予想や売買時期に触れない、④ 個別提案をしない、の 4 線を厳守する。本整理は法的助言ではないため、公開前に専門家へ確認する。
4. **禁止語と言い換えの徹底**:
   - 画面・定義 JSON・図表・構造化データ・しるべの台詞で次の禁止語を使わない。
   - **禁止語**: 「当たる」「儲かる」「買い時」「売買の目安」「過熱」「買われすぎ」「売られすぎ」「開運指数」「科学が占いを証明した」、およびサイト名を主語にして「〜では」と書く宣伝調。
   - **重要特記事項（内閣府 消費動向調査の項目名）**: 消費動向調査の 4 項目目の公式名称には上記の禁止語を含む表記があるが、本サイトの画面・文章ではそのまま使わず、必ず **「耐久消費財の購入に関する判断」** と言い換える。
   - **安全な書き換え例**: 「過去 156 週の中で上位何%の位置にあるか」「差が観測された（標本数・区間つき）」「売買の判断には使えません」「このページでは／本定義では」。
5. **非因果・科学の限界の明記**:
   - 「相関（一緒に動くこと）は因果（原因と結果）ではない」を明記する。
   - 「科学が占いを証明した」とは一切書かない。九星気学の査読研究が 2026-11-29 時点で見つかっていない事実を正直に記す。
6. **配色ルール（紺と金。緑と赤は判定だけ）**:
   - 見出し・数式枠・リンク・ボタン・図表は **紺（ライト `#1e3a6e` / ダーク `#8cb4ff`）** と **金（ライト `#8a6216`・`#c9a54a` / ダーク `#dfb968`）** のみを使う。
   - 緑（`--theme-good`）と赤（`--theme-bad`）は既存の方位吉凶判定専用であり、方法論ページでは警告帯・強調・図表を含め一切使わない。
7. **案内役「しるべ」の出し方**:
   - 既存の `GuideCharacter` / `GuideAvatar`（`size="sm"`, `loading="lazy"`, `pose="magnifier"` または `"compass"`）を使う。チャット用ちび版は使わない。ページの主役（見出し・要旨）より上には置かず、数式ブロック直前や限界・ダウンロード欄の脇に控えめに置く。
   - 台詞は **40 文字以内の非断定文** とする（例: 数式前「式のすぐ下に、言葉だけの説明も置いています」、限界欄「過去の記録です。将来の予想や売買には使えません」、再現欄「同じ手順で、手元でも同じ数字を確かめられます」）。
8. **AI・個人情報の禁止**:
   - 有料 AI の埋め込み（解説の自動生成・質問チャット等）を行わない。
   - 個人情報の入力欄や保存を行わない。

---

## 9. 画面の骨組み（ワイヤーのテキスト図）

### 9.1 方法論入口ページ（`/bunseki/methodology`）

```text
【PC 幅（lg 以上、外側 max-w-[1700px]）】
+-----------------------------------------------------------------------+
| パンくず: ホーム > 多角的な分析 > 方法論                               |
| H1: ものさしの作り方（指標の定義と計算方法）   [版: v1.0 / 更新日]    |
| [注記枠(紺)] 未査読の技術報告です / 本物の VIX ではありません(Cboeへ) |
+----------------------------------------------+------------------------+
| <article> 本文エリア (minmax(0, 1fr))        | <aside> 追従右列(300px)|
|                                              | +--------------------+ |
| ## 1. 要旨と位置づけ                         | | 目次 (TOC)         | |
|   ブラックボックスにしない約束（3行）        | | 1. 要旨と位置づけ  | |
|                                              | | 2. 指標一覧        | |
| ## 2. 公開している指標の一覧 (2列カード)     | | 3. 共通計算ルール  | |
| +--------------------+ +-------------------+ | | 4. データ源と規約  | |
| | 週の不安のものさし | | 月の不安のものさし| | | 5. 全体の変更履歴  | |
| | CP-ANX-W [週次]    | | CP-ANX-M [月次]   | | | 6. 参考文献・引用  | |
| | 定義と計算例を見る→| | 定義と計算例を見る| | +--------------------+ |
| +--------------------+ +-------------------+ | +--------------------+ |
| | 先物建玉偏り CP-COT| | 関心指数 CP-SPI   | | | 関連ページ         | |
| +--------------------+ +-------------------+ | | ・ダッシュボード   | |
| | 暦区分関心差 CP-CAL-DIFF                 | | | ・月次レポート一覧 | |
| +------------------------------------------+ | | ・検証計画 /kensho | |
|                                              | | ・関連ブログ 3本   | |
| ## 3. 全指標に共通するルール                 | +--------------------+ |
|   ・週・月・日を混ぜない原則                 |                        |
|   ・等重み固定 / 丸め / 遡及改訂 / SplitMix64|                        |
| [枠(金破線)] 暦の目安と実測値の区別の図解    |                        |
|                                              |                        |
| ## 4. データ源と利用規約（規約「○」一覧表）  |                        |
| ## 5. 全体の変更履歴（7列表）                |                        |
| ## 6. 共通参考文献・引用のしかた             |                        |
+----------------------------------------------+------------------------+

【スマホ幅（375px、縦 1 列・全要素 min-w-0）】
+-----------------------------+
| パンくず                    |
| H1 + [v1.0]                 |
| [注記枠(紺)] 未査読・非VIX  |
| [▶ 目次を開く (折りたたみ)] |
| ## 1. 要旨と位置づけ        |
| ## 2. 指標一覧 (縦1列カード)|
| ## 3. 共通計算ルール        |
| ## 4. データ源と規約(横スク)|
| ## 5. 全体の変更履歴(横スク)|
| ## 6. 参考文献・関連リンク  |
+-----------------------------+
```

### 9.2 指標詳細ページ（`/bunseki/methodology/cp-anx-w` 等）

```text
【PC 幅（lg 以上、外側 max-w-[1700px]）】
+-----------------------------------------------------------------------+
| パンくず: ホーム > 多角的な分析 > 方法論 > CP-ANX-W [> v1.0]          |
| [旧版バナー(旧版URL時のみ)] 旧版 v1.0 の固定記録です → 最新版へ       |
| H1: 週の不安のものさし（CP-ANX-W）定義と計算方法                      |
| メタ帯: [版 v1.0] [頻度: 週次] [公開: 2026-11-29] [未査読の技術報告]  |
| [注記枠(紺)] VIX 本体ではありません(Cboe公式リンク)  [← ダッシュボード]|
+----------------------------------------------+------------------------+
| <article> 論文形式 10 章                     | <aside> 追従右列(300px)|
|                                              | +--------------------+ |
| ## 1. 要旨 (#abstract)                       | | この定義の固定情報 | |
| ## 2. 背景と目的 (#background)               | | 版: v1.0           | |
| ## 3. データ (#data)  [出典・規約・取得日表] | | 固定URL: /v1.0     | |
| ## 4. 方法 (#method)                         | | [URLをコピー]      | |
|   [しるべ(sm)]「式の下に言葉の説明もあります」| +--------------------+ |
|   +----------------------------------------+ | +--------------------+ |
|   | [数式枠 (overflow-x-auto / ServerMath)]| | | 目次 (1〜10章)     | |
|   |     r_{m,w} = (Long - Short) / OI      | | +--------------------+ |
|   | [LaTeXを見る / コピー]                 | | +--------------------+ |
|   | 言葉での説明: 買い建玉と売り建玉の差…  | | | 再現用ファイル一式 | |
|   | 記号表: Long=買い建玉 / OI=総建玉      | | | ・定義 JSON        | |
|   +----------------------------------------+ | | ・入出力 CSV       | |
| ## 5. 計算例 (#example)                      | | | ・参照コード (.py) | |
|   [実データ 2026-11-17 検算表 / 8週教材例]   | | | ・テストベクトル   | |
|   ※仮値・合成データの指標はここに注記枠      | | | ・SHA256SUMS.txt   | |
| ## 6. 結果の読み方 (#reading)                | +--------------------+ |
| ## 7. 限界（意味しないこと）(#limits)        |                        |
|   [しるべ(sm)]「過去の記録です。売買不可」   |                        |
| ## 8. 変更履歴 (#changelog)                  |                        |
| ## 9. 参考文献 (#references)                 |                        |
| ## 10. 引用のしかた・再現ファイル (#citation)|                        |
+----------------------------------------------+------------------------+

【スマホ幅（375px）】
+-----------------------------+
| パンくず + [旧版バナー]     |
| H1 + メタ帯 + 非VIX注記     |
| [▶ 目次を開く (折りたたみ)] |
| 1.要旨 〜 4.方法            |
|  +-----------------------+  |
|  | 数式 ← 横スクロール → |  |
|  | [LaTeX / コピー]      |  |
|  | 言葉での説明・記号表  |  |
|  +-----------------------+  |
| 5.計算例(表は枠内横スク)    |
| 6.読み方 〜 9.参考文献      |
| 10.再現用ダウンロード欄     |
| 10.引用欄(日本語 / BibTeX)  |
+-----------------------------+
```

### 9.3 ダウンロード欄（再現性パッケージ UI）の骨組み

※ ワイヤー内のファイル名・SHA-256 の値はレイアウト確認用のダミーである（実際の値は公開時に `sha256sum` で作る）。

```text
+-------------------------------------------------------------------+
| 再現用ファイル一式（CP-ANX-W / v1.0 / 凍結日: 2026-11-29）        |
| ライセンス: [決定後表記]  出典・規約詳細: SOURCES.md              |
+-------------------------------------------------------------------+
| ファイル名                  | 種別       | SHA-256 (先頭12桁)| 操作|
|-----------------------------|------------|-------------------|-----|
| cp-anx-w.json               | 定義 JSON  | a1b2c3d4e5f6…     |[DL] |
| cp-anx-w-inputs.csv         | 入力 CSV   | 7890abcd1234…     |[DL] |
| cp-anx-w-outputs.csv        | 出力 CSV   | ef1234567890…     |[DL] |
| cp_anx_w.py                 | 参照実装   | 998877665544…     |[DL] |
| cp-anx-w-vectors.json       | テスト例   | 112233445566…     |[DL] |
| SOURCES.md                  | 出典・規約 | 5566778899aa…     |[DL] |
| SHA256SUMS.txt              | 検証一覧   | —                 |[DL] |
+-------------------------------------------------------------------+
| 手元での検証例:                                                   |
|   $ sha256sum -c SHA256SUMS.txt                                   |
|   $ python3 cp_anx_w.py --verify cp-anx-w-vectors.json            |
| [しるべ(sm)]「同じ手順で、手元でも計算し直せますよ」              |
+-------------------------------------------------------------------+
```

---

## 10. 実装の大きさ・PR の分け方・段階分け

`CLAUDE.md` の規則 **「1 PR = 1〜3 ファイル」** を守り、小さな単位で段階的に実装する。

### 10.1 段階分けと見積もり一覧

| 段階 | 範囲 | ファイル数目安 | PR 数目安 | 人日の目安 | 前提条件 |
| --- | --- | --- | --- | --- | --- |
| **第 1 段（MVP）** | 方法論入口（`/bunseki/methodology`）＋ `CP-ANX-W` / `CP-ANX-M` 詳細・版つき固定 URL ＋ 定義 JSON ＋ ServerMath ＋ `TechArticleJsonLd` | 15〜18 ファイル | 7〜9 PR | 4.0〜5.5 人日 | ページ名・URL 言語の確定 |
| **第 2 段（再現性）** | CSV・`SOURCES.md`・参照実装（`scripts/bunseki/reference/` + `public/bunseki/v1.0/`）・テストベクトル・`SHA256SUMS.txt`・ダウンロード UI・`SoftwareSourceCodeJsonLd` | 12〜15 ファイル | 5〜7 PR | 3.0〜4.5 人日 | **ライセンスと正の言語の確定** |
| **第 3 段（全指標＋引用）** | 残り 3 指標（`CP-COT` / `CP-SPI` / `CP-CAL-DIFF`）の詳細ページ・定義 JSON・テストベクトル、引用コピー UI（日本語 / BibTeX）、旧版切替バナー・併記比較表 | 10〜13 ファイル | 4〜6 PR | 2.5〜3.5 人日 | 第 1・2 段の稼働確認 |
| **合計** | 全 5 指標の方法論・再現性公開一式 | **37〜46 ファイル** | **16〜22 PR** | **9.5〜13.5 人日** | — |

### 10.2 第 1 段の PR 分割案（1 PR = 1〜3 ファイル）

1. **PR 1（定義スキーマと JSON）**: `src/lib/bunseki/methodologyTypes.ts`, `public/bunseki/v1.0/definitions/cp-anx-w.json`, `public/bunseki/v1.0/definitions/cp-anx-m.json`（3 ファイル）
2. **PR 2（サーバー側数式部品）**: `src/components/bunseki/ServerMath.tsx`, `src/components/bunseki/FormulaBlock.tsx`, `src/components/bunseki/FormulaSourceToggle.tsx`（3 ファイル）
3. **PR 3（構造化データ拡張）**: `src/components/JsonLd.tsx`（`TechArticleJsonLd` 追加・`DatasetJsonLd` 拡張）, `__tests__/bunsekiMethodologyJsonLd.test.ts`（2 ファイル）
4. **PR 4（共通レイアウトとコンテンツ読込）**: `src/app/bunseki/methodology/layout.tsx`（`katex.min.css` 閉じ込め）, `src/lib/bunseki/methodologyContent.ts`, `src/components/bunseki/MethodologyToc.tsx`（3 ファイル）
5. **PR 5（方法論入口ページ）**: `src/app/bunseki/methodology/page.tsx`, `__tests__/bunsekiMethodologyPage.test.tsx`（2 ファイル）
6. **PR 6（指標詳細・版つき固定・`/latest`）**: `src/app/bunseki/methodology/[id]/page.tsx`, `src/app/bunseki/methodology/[id]/[version]/page.tsx`, `src/app/bunseki/methodology/[id]/latest/route.ts`（3 ファイル）
7. **PR 7（導線・サイトマップ・llms.txt）**: `src/lib/siteStructure.ts`, `next-sitemap.config.js`, `src/app/llms.txt/route.ts`（3 ファイル。`llms-full.txt` は次 PR で分離可）
8. **PR 8（自動検証テスト群）**: `__tests__/bunsekiMethodologyKatex.test.ts`, `__tests__/bunsekiMethodologyPolicy.test.ts`（禁止語・出典・VIX 注記・赤緑不使用・定義一致）（2 ファイル）

---

## 11. テスト設計

既存の Vitest（`npm test`）と Playwright を用い、公開前に次の 11 項目を自動検証する。

1. **数式レンダリングとエラー耐性（Vitest）**:
   - 全定義ファイル内の LaTeX 文字列を `katex.renderToString(..., { throwOnError: true, output: "htmlAndMathml", strict: "error", trust: false })` に通し、例外や `.katex-error` が 0 件であること。
   - 出力 HTML に `.katex-html` と `<math>`（MathML）が両方含まれること。
   - 意図的に壊れた LaTeX を渡したとき、描画部品がクラッシュせず安全なフォールバックを返すこと。
   - `ServerMath.tsx` に `"use client"` が無く、`katex.min.css` が `src/app/layout.tsx` や `src/app/globals.css` に import されていないこと。
2. **禁止語検査（Vitest 静的走査）**:
   - 方法論ページ・定義 JSON・文言辞書・しるべ台詞に禁止語（当たる・儲かる・買い時・売買の目安・過熱・買われすぎ・売られすぎ・開運指数・科学が占いを証明・サイト名主語の宣伝調）が含まれないこと。
   - 消費者態度指数の 4 項目目が「耐久消費財の購入に関する判断」と表記されていること。
3. **出典表示・規約・必須注記の検査（Vitest）**:
   - 全データ源に出典名・公式 URL・取得日・「加工して作成」表記があること。
   - e-Stat API を使用する指標のページが既存の `__tests__/estatApiCredit.test.ts` に登録され、指定クレジットが一字一句一致すること。
   - CFTC・FRB の印章・ロゴ画像参照がないこと。
   - 「未査読の技術報告」表記、「VIX 本体ではない」常時注記、Cboe 公式リンクが存在すること。
4. **定義ファイル（JSON）と定義書（Markdown）の数値一致（Vitest）**:
   - 定義 JSON の窓幅（`156`, `60`, `365`）・重み（`1/3`）・トリム率（`0.05`）・最低カバー率（`0.90`）・置換回数（`2000`）・ブロック長（`7`）・許容誤差（`1e-9`）・計算例の代表値が、定義書 `docs/antigravity/2026-11-29-indicator-definitions.md` の記述と食い違わないことを照合する。
5. **テストベクトルと参照実装の一致（CI クロス言語テスト）**:
   - `public/bunseki/v1.0/vectors/*.json` を Python 参照実装と TypeScript 本番実装の両方で実行し、すべての期待出力と `|actual - expected| <= 1e-9` で一致すること。
   - `SplitMix64` の乱数列が Python と TypeScript（`BigInt`）で完全一致すること。
   - 境界ケース（総建玉 0、1 契約欠損、カバー率 90% 未満、`n < 5`）が期待どおり `null` / `pending` / 標本不足になること。
6. **リンク切れ・アンカー一致検査（Vitest + ビルド後確認）**:
   - ページ内の内部リンク（`/bunseki`, `/bunseki/report`, `/kensho`, 既存ブログ 3 本, 版つき URL, `public/bunseki/v1.0/**` ファイル）がすべて実在すること。
   - 目次（TOC）の `#id` と本文見出しの `id` が 1 対 1 で一致すること。
7. **構造化データ（JSON-LD）検証（Vitest）**:
   - 全方法論ページの JSON-LD が正しい JSON として解析でき、`ScholarlyArticle` が 0 件であること。
   - `TechArticle` / `Dataset` / `SoftwareSourceCode` / `BreadcrumbList` / `DefinedTermSet` の必須プロパティが揃い、`author`・`publisher` が `#organization` で「しるべ」を含まないこと。
8. **スマホ幅・ダークモード検証（Playwright）**:
   - 幅 `375px` と `1280px` × ライト / ダーク（`html.dark`）の 4 通りで、ページ全体の横はみ出し（`document.documentElement.scrollWidth <= window.innerWidth`）が 0 件であること。
   - 長い数式が数式枠内だけで横スクロールし、文字コントラストが WCAG AA を満たすこと。
9. **版つき固定 URL とリダイレクトの検証（Vitest / Playwright）**:
   - `/bunseki/methodology/{指標ID}` と `/bunseki/methodology/{指標ID}/v1.0` が HTTP 200 を返すこと。
   - `/bunseki/methodology/{指標ID}/latest` が HTTP 307（301 ではない）で最新版へ遷移すること。
   - 存在しない指標 ID や版番号が HTTP 404 を返すこと。
   - サーバー描画ページ内の日付整形に `timeZone: "Asia/Tokyo"` が指定されていること（既存 `serverPagesDateTimeZone.test.ts` 準拠）。
10. **CSV スキーマとチェックサム検証（Vitest）**:
    - 公開 CSV が UTF-8（BOM なし）・規定ヘッダ一致・欠損の `0` 埋めなし・頻度混在なしであること。
    - `public/bunseki/v1.0/SHA256SUMS.txt` の全行が実ファイルの SHA-256 と一致し、ディレクトリ内の公開ファイルに漏れがないこと。`SOURCES.md` が存在すること。
11. **配色テスト（赤緑を使っていない）（Vitest 静的検査）**:
    - `src/app/bunseki/methodology/**` および方法論専用コンポーネントに `--theme-good` / `--theme-bad` や赤・緑系 Tailwind クラス（`red-`, `rose-`, `green-`, `emerald-` 等）が含まれないこと。

---

## 12. 公開前に Site Audit が見るチェックリスト（20 項目）

公開前審査および夜間監査（`.github/workflows/site-audit.yml`）で確認する 20 項目である。

- [ ] **1. 未査読の技術報告である旨の明記**: 全方法論ページの冒頭に「外部査読を受けた学術論文ではなく、サイト運営の技術報告である」旨が表示されている。
- [ ] **2. `ScholarlyArticle` 未使用**: 構造化データに `ScholarlyArticle` が使われておらず、`TechArticle`・`Dataset`・`SoftwareSourceCode`・`BreadcrumbList`・`DefinedTermSet` がページ種に応じて正しく出力されている。
- [ ] **3. 著者は組織（しるべ非著者）**: JSON-LD の `author` / `publisher` / `creator` が `#organization` であり、案内役「しるべ」が著者になっていない。
- [ ] **4. VIX 非該当の常時明記**: 「これは VIX（恐怖指数）そのものではありません。公開データから作った別の指標です」と Cboe 公式リンクが常時表示されている。
- [ ] **5. 規約「○」データ限定と出典・加工表記**: 採用データがすべて規約「○」に限られ、出典名・公式 URL・取得日・「加工して作成」の表記が画面と `SOURCES.md` の両方にある。
- [ ] **6. e-Stat API 指定クレジット一致**: e-Stat API 使用指標のページに指定文言が一字一句そのまま載り、`__tests__/estatApiCredit.test.ts` に登録されている。
- [ ] **7. CFTC・FRB の印章・ロゴ不使用**: CFTC および FRB の印章・ロゴ画像が使われていない。
- [ ] **8. 禁止表現ゼロ**: 画面・定義 JSON・図表・構造化データ・しるべ台詞に禁止語（当たる・儲かる・買い時・売買の目安・過熱・買われすぎ・売られすぎ・開運指数・科学が占いを証明・サイト名主語の宣伝調）が無い。消費者態度指数の 4 項目目が「耐久消費財の購入に関する判断」になっている。
- [ ] **9. 投資助言非該当と非因果の明記**: 無料・登録不要・個別銘柄なし・予想や売買時期の記載なしであり、相関は因果でない旨と「意味しないこと」が明記されている。
- [ ] **10. 占いと実測の視覚的区別**: 「暦の目安（金破線枠）」と「公開データの実測（紺実線枠）」と「日次別記録」が枠・背景・ラベルで明確に分かれている。
- [ ] **11. 数式のサーバー側描画と CSS 閉じ込め**: `katex.renderToString` が Server Component で動き、クライアント JS に KaTeX が乗らず、`katex.min.css` が `/bunseki/methodology` 配下だけに限定されている。
- [ ] **12. MathML・言葉の説明・LaTeX ソース完備**: 全数式に MathML（`htmlAndMathml`）、直下の言葉説明、記号表、LaTeX ソース表示/コピーがあり、数式エラー（`.katex-error`）が 0 件である。
- [ ] **13. 仮値・合成データの明示**: `CP-ANX-M` の消費者態度指数計算例が「仮値」であること、`CP-CAL-DIFF` の計算例が「教材用の合成データ」であることが画面上で明確に区別されている。
- [ ] **14. 再現性パッケージとチェックサム一致**: 定義 JSON・CSV・参照実装・テストベクトルが `public/bunseki/v1.0/` に揃い、許容誤差 `1e-9` の検証と `SHA256SUMS.txt` が 100% 一致する。
- [ ] **15. 確定値不変と遡及改訂のルール実装**: 確定済み月次レポートおよび凍結 CSV を上書きせず、改訂時は別列併記＋改訂履歴追記とする運用と変更履歴表が整っている。
- [ ] **16. 版つき固定 URL・転送・検索設定の整合**: `/v1.0` が HTTP 200、`/latest` が HTTP 307 を返し、最新版は `INDEXED_ROBOTS`（`max-image-preview: large`）、旧版 `noindex` ページが `sitemap.xml` から除外され `robots.txt` で塞がれていない。
- [ ] **17. 配色ルールと WCAG AA**: 紺と金のみで統一され、緑と赤（判定色）が使われておらず、ライト・ダーク両方で WCAG AA コントラストを満たす。
- [ ] **18. スマホ幅とダークモードの崩れゼロ**: 375px 幅および `html.dark` でページ全体の横はみ出しがなく、長い数式と表が枠内だけで横スクロールする。
- [ ] **19. アクセシビリティと往復導線**: 目次 `<nav>`・固定アンカー・見出し階層・図表の `alt`/`caption` が揃い、`/bunseki`・月次レポート・`/kensho`・既存ブログ 3 本・`llms.txt` との相互リンク切れが 0 件である。
- [ ] **20. しるべ規約・非 AI・個人情報ゼロ**: 「しるべ」が 40 文字以内・非断定・`loading="lazy"`・主役より下に配置され、有料 AI 埋め込みと個人情報収集が存在しない。

---

## 13. 未決事項（ふしぎさんへの確認事項）

実装（とくに第 1 段の公開名確定と第 2 段のオープンコード公開）に進む前に、次の 8 点を確認したい。

1. **ライセンスの決め方（コード・文章・データ別）**  
   現在リポジトリに `LICENSE` ファイルが無い。推奨案「参照実装コード＝MIT License、文章・定義 JSON＝CC BY 4.0、CSV データ＝一次出典の規約（PDL1.0 / CC0 / public domain）」でよいか、あるいは現行 `/terms` の範囲にとどめるか。
2. **オープンコードの置き場所と公開範囲**  
   リポジトリ内 `scripts/bunseki/reference/` を正本とし、サイト上の `public/bunseki/v1.0/reference/` から直接ダウンロードできる形で公開してよいか。参照実装だけを切り出した公開 GitHub リポジトリも別に作るか。
3. **Python と TypeScript のどちらを正とするか**  
   推奨案「数理の参照実装＝Python、サイト本番実行＝TypeScript とし、共通テストベクトルで `1e-9` 以内の一致を CI で保証する」でよいか。保守の軽さを優先して TypeScript 1 本に絞るか。
4. **URL の言語（英字スラッグ vs 日本語スラッグ）**  
   推奨案「英字スラッグ `/bunseki/methodology/cp-anx-w/v1.0`」（既存 `/contact` の方針や BibTeX・CSV 名との統一に合致）でよいか、日本語スラッグ（例 `/bunseki/houhouron/...`）にするか。
5. **利用者向けのページ名（3 案から選択）**  
   - **案 1（推奨）: 「ものさしの作り方（定義と計算方法）」** — 「不安のものさし」と揃い、初見でも中身が直感的に伝わる。
   - **案 2: 「計算のしくみとデータ（定義書）」** — 透明性とデータ公開を前面に出す落ち着いた名前。
   - **案 3: 「指標の定義と再現手順（技術報告）」** — 論文・技術報告らしさを最も強く打ち出す名前。
6. **査読の扱い**  
   全ページ冒頭に「外部査読を受けていないサイト運営の技術報告」と正直に書き、構造化データも `TechArticle`（`ScholarlyArticle` は使わない）とする方針でよいか。
7. **DOI（永続的な文献識別子）を取るか**  
   当面は DOI なしで自サイト固定 URL＋版番号＋参照日で引用する方針でよいか。将来 Zenodo（無料の公開研究リポジトリ）等で DOI を取る場合は「① ライセンス確定、② 公開アーカイブの凍結、③ 著者名義（組織名か個人名か）の確定」の 3 条件が要る。
8. **旧版の `noindex` の扱い**  
   新版公開後の旧版固定 URL（例 `v1.1` 公開後の `/v1.0`）は、推奨案「`noindex, follow`（検索結果から外し、直接アクセスと引用リンクの HTTP 200 は永久維持）」でよいか、`index` のまま検索に残すか。

---

## 付録. 確認メモ（2026-11-29 JST、Grok Bot の確認結果）

この設計書が前提にしたサイトの現状は、`master` `5bc6e78a` を `git show origin/master:<path>` で読んで確認した。

| 前提 | 確認結果 |
| --- | --- |
| `katex` が依存に入っている | `package.json` に `"katex": "^0.19.1"`（`@types/katex` も） |
| 既存の `MathFormula.tsx` は client + `next/dynamic` 前提 | 確認済み（`"use client"`、`renderToString`、`throwOnError:false`、`trust:false`） |
| ブログ本文に数式プラグインは無い | `react-markdown` + `remark-gfm` のみ |
| `JsonLd.tsx` に `ScholarlyArticle`・`TechArticle`・`SoftwareSourceCode` は無い | 確認済み。`DatasetJsonLd` の `license` は `/terms` |
| `INDEXED_ROBOTS` / `NOINDEX_ROBOTS`、`CORE_ROUTES`（`group: "verify"`）がある | `src/lib/siteStructure.ts` で確認 |
| `globals.css` に `@custom-variant dark`、`--theme-good` / `--theme-bad` / `--wg-surface` / `--theme-subtle` / `--theme-gold-soft` | 確認済み |
| `GuideCharacter` / `GuideAvatar`、`blogToc.ts`、`llms.txt` ルート、`robots.ts`、`estatApiCredit.test.ts`、`site-audit.yml` | すべて実在 |
| ブログ 3 本のスラッグ | `content/blog/` に 3 本とも実在 |
| `LICENSE` ファイルが無い | リポジトリ直下に無い（確認済み）。ライセンスはふしぎさんの決定待ち |

本設計書が新規に作る前提のファイル（`src/components/bunseki/*`、`public/bunseki/v1.0/*` など）は、まだ存在しない。`ScholarlyArticle` を使わない判断、サーバー側 KaTeX、307 の `/latest`、旧版の `noindex` 推奨は、agy の案を Grok Bot が読んで妥当と判断したもの。最終決定は第 13 節の未決事項でふしぎさんに確認する。
