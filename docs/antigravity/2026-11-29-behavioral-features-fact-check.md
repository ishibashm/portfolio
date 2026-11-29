# 行動予測の機能案：出典・数値の事実確認ログ（2026-11-29）

対象: 同じフォルダの `behavioral-features-index`、`move-cost-reality-check`、`base-rate-and-satisficing`、`premortem-calibration-journal`。
下書きは agy v1.5.19／gemini-4-neon-xhigh。確認は Grok Bot（記憶にある書誌情報と、リポジトリ `master` `5bc6e78a` の実コードの照合）。**論文の本文そのものを今回開き直してはいない**。実装前に、画面や文面で数字を引く場合は原典を一度開くこと。

## 1. 引用した理論・研究（書誌の確認）

| 理論 | 書誌（文書に載せたもの） | 確認結果 |
| --- | --- | --- |
| アンカリング | Tversky & Kahneman (1974), *Science* 185(4157), 1124–1131 | 実在。総説の論文 |
| 基準率の無視 | Kahneman & Tversky (1973), *Psychological Review* 80(4), 237–251 | 実在。基準率を主題にした論文はこちら（1974年のものは総説） |
| ベイズの定理 | Bayes (1763), *Phil. Trans. R. Soc.* 53, 370–418（Price が送付） | 実在 |
| プロスペクト理論・損失回避 | Kahneman & Tversky (1979), *Econometrica* 47(2), 263–291 | 実在 |
| フレーミング | Tversky & Kahneman (1981), *Science* 211(4481), 453–458 | 実在 |
| 参照クラス予測・計画錯誤の原型 | Kahneman & Tversky (1979), *Intuitive prediction: Biases and corrective procedures*, TIMS Studies in Management Science 12, 313–327 | 実在。上のプロスペクト理論とは**別の論文**。INDEX に注記を追加 |
| 外的視点の実務への展開 | Flyvbjerg (2006), *Project Management Journal* 37(3), 5–15 | 実在 |
| 計画錯誤 | Buehler, Griffin & Ross (1994), *JPSP* 67(3), 366–381 | 実在 |
| 現在バイアス・双曲割引 | Laibson (1997), *QJE* 112(2), 443–478 | 実在 |
| 選択過多 | Iyengar & Lepper (2000), *JPSP* 79(6), 995–1006 | 実在。ただし再現は一様でない。**Scheibehenne, Greifeneder & Todd (2010), *J. Consumer Research* 37(3), 409–425 のメタ分析（平均効果がほぼゼロ、条件依存）を設計2に追記**し、断定を避ける書き方にした |
| 満足化 | Simon (1956), *Psychological Review* 63(2), 129–138 | 実在 |
| プリモーテム | Klein (2007), *Harvard Business Review* 85(9), 18–19 | 実在。**根拠研究として Mitchell, Russo & Pennington (1989), *J. Behavioral Decision Making* 2(1), 25–38（前向きの後知恵）を設計3に追記** |
| 確証バイアス | Wason (1960), *Q. J. Experimental Psychology* 12(3), 129–140 | 実在（2-4-6課題） |
| バーナム／フォアラー効果 | Forer (1949), *J. Abnormal and Social Psychology* 44(1), 118–123 | 実在 |
| 較正・ブライアスコア | Brier (1950), *Monthly Weather Review* 78(1), 1–3 | 実在。**原論文は多カテゴリの和で、二値では本文の式の2倍（0〜2）になる**。設計3はこの点を正しく書いており、画面は0〜1の現代の規約を使う旨が明記されている |
| サンクコスト | Arkes & Blumer (1985), *Organizational Behavior and Human Decision Processes* 35(1), 124–140 | 実在（INDEX候補5） |
| 後悔理論 | Loomes & Sugden (1982), *Economic Journal* 92, 805–824 | 実在（INDEX候補5・9） |
| 平均への回帰 | Galton (1886), *J. Anthropological Institute* 15, 246–263 | 実在（INDEX候補6）。現代の「割安物件の極端値」への応用は設計者の類推であり、論文の主張ではない |

捏造・存在しない引用は見つからなかった。誤りの疑いがあった「Kahneman & Tversky, 1979」の同一表記（2つの別論文を指す）は、INDEX に論文名を足して区別した。

## 2. 数値・事実の照合（リポジトリ `master` `5bc6e78a`）

| 下書きの記述 | 照合結果 | 対応 |
| --- | --- | --- |
| ヘドニック回帰の R² が主要府県で 0.57〜0.74 | `src/data/marketStats.json` の47都道府県で **0.54〜0.80**（東京都 0.70） | 設計1の文を実測に直し、「実装時はJSONから動的に読む」と明記 |
| 掲載の取り込みは 2026年9月13日で停止（文言を固定） | `marketStats.json` の `generatedAt` は 2026-09-13。文言は `listingSnapshotNote`（`src/lib/listingFreshness.ts`）が出す | 設計1で、固定文言をやめ関数の出力に従う形へ。テストも日付固定をやめた |
| 凶が 83〜88% | `blog/what-this-tool-can-and-cannot-decide.md` と一致 | そのまま |
| 凶の理由の内訳 62.9〜72.5%／27.5〜37.1% | `blog/why-bad-directions-feel-frightening.md` と一致 | 設計2に、記事と同じ定義・同じ条件で出す旨を追記 |
| 土用殺（NOISE_DOYOU）を「誰にでも同じ凶」に入れる | 記事の分類（X に土用殺を含める）とは一致。ただし `gradeForPurpose`（`src/utils/tripPurpose.ts`）では土用殺は段階 D、五大凶殺が X | 食い違いを設計2の本文と「要確認」に明記。パネルで「どの段階を数えているか」を併記する |
| `NOISE_GOU/ANKEN/HA/DOYOU/HONMEI/TEKI/GETSUMEI/GETSUTEKI/VOID` | すべて実在 | そのまま |
| 参照した既存の部品・ファイル（`HedonicFactorTable`、`SpotVerdict`、`CandidateSave`、`AuspiciousDayFinder`、`SavedAnalysisPanel`、`AiExportBox`、`listingDetails.ts`、`auspiciousDayFilter.ts`、`estatRent.json` など） | すべて実在 | そのまま。新規と明記されたものは未作成 |
| リンク先のブログ6本 | すべて実在し `draft: false` | そのまま。下書き中の `job-fit-and-business-results` へのリンクは含まれていない |
| 「転職専用の画面は無い」 | 本当（`kigakuMeanings.ts` の象意と `metaphysicalApis.ts` の文にだけ転職が出る） | そのまま |

## 3. サイトの決まりの点検

- 「Cloud Paletteでは」: 使われていない（機械的に検索して確認）。
- 緑・赤: 新しい部品では使わない方針が各設計書に明記されている（既存の吉凶表示は変えない）。
- 占いの扱い: 「占いの精度を上げるものではない」「効果が科学的に確認されたものではない」を各設計書の計算の項に記載。「科学が占いを証明した」という記述なし。
- 予算・AI: 有料AIなし、計算は端末側か既存の静的データ。追加費用 0 円の見込み。
- 個人情報: 生年月日・住所の実例なし（ブログ記事の架空の例を引くときは、記事側の記載に従う）。秘密情報なし。
- 案内役: 「しるべ」の口調の例文あり。

## 4. 残る確認事項（実装前）

- 設計1: `listingDetails.ts` の金額の単位（円）とキー名（`rentYen`、`managementFeeYen`、`walkMinutes` を確認済み）に、広さ・築年のキーを合わせる。更新料の発生の数え方（2年居住で0回か1回か）を決める。
- 設計2: `route.ts`（`/api/relocation/auspicious-days`）の応答へ `badBreakdown` を足すとき、キャッシュ・型・既存テストへの影響を見る。土用殺の段階の数え方（上記）を記事とそろえる。
- 設計3: 較正の最低件数 N≥5 は設計上の目安で、統計的な基準ではない。画面では「検定ではない」ことを書く。
- 提案文書（`behavioral-insights-proposal.md`）は基準率の出典に Tversky & Kahneman (1974) を挙げている。直接の論文は Kahneman & Tversky (1973)。実装時の文面ではそちらを使う。
