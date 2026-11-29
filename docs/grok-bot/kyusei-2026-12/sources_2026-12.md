# 根拠一覧（2026年12月・九星別下書き）

作成: 2026-11-29（日本時間）。公開・PR・DB書き込みはしていない。
方位の値は、サイト制作担当のコード出力を正とした。本番ページ `/houi/2026/N/12` および `/calendar/2026-12` の表示と、全9星で一致した。

## 1. 12月の月盤（サイト）

| 項目               | 値                                                                                                          | 根拠                                       |
| ------------------ | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| 期間の始まり       | 大雪 2026-12-07 11:52:40 JST（計算値）                                                                      | https://cloud-palette.com/calendar/2026-12 |
| 次の節入り         | 小寒 2027-01-05 23:10:00 JST（計算値）                                                                      | https://cloud-palette.com/calendar/2027-01 |
| 本文の期間の書き方 | 「12月7日から、次の節入り（2027年1月5日・小寒）まで」（構成案。サイト画面は「〜1月5日」）                   | 構成案 §2.1、§8                            |
| 中宮               | 七赤金星（金銭・悦び・言葉）                                                                                | `/calendar/2026-12`                        |
| 12/1〜12/6         | 前の月（11/8〜12/6、中宮は八白土星）                                                                        | `/calendar/2026-12`                        |
| 共通の凶           | 東=五黄殺、西=暗剣殺、南=月破                                                                               | `/calendar/2026-12`、各 `/houi/2026/N/12`  |
| 引越しに向く日     | 1・2・4・9・15・21・27日（1・2・4日は前の盤）。15・27日は大安＋一粒万倍日。16日は天赦日＋一粒万倍日だが赤口 | `/calendar/2026-12`                        |

節気時刻はサイトの計算値で、公式暦と数分の差があり得る。

## 2. 九星別の12月（サイト制作の計算値＝本番表示と一致）

| 星       | 12月の回座   | 吉方位         | 星だけの凶方位（共通の東・西・南に加えて）                 | 月ページ        | 年ページ     |
| -------- | ------------ | -------------- | ---------------------------------------------------------- | --------------- | ------------ |
| 一白水星 | 北東（艮宮） | 北・南東       | 北東=本命殺、南西=本命的殺                                 | /houi/2026/1/12 | /houi/2026/1 |
| 二黒土星 | 南（離宮）   | 南東           | 北=本命的殺（南の本命殺は月破に隠れる）                    | /houi/2026/2/12 | /houi/2026/2 |
| 三碧木星 | 北（坎宮）   | 北東           | 北=本命殺（南の本命的殺は月破に隠れる）                    | /houi/2026/3/12 | /houi/2026/3 |
| 四緑木星 | 南西（坤宮） | なし           | 南西=本命殺、北東=本命的殺                                 | /houi/2026/4/12 | /houi/2026/4 |
| 五黄土星 | 東（震宮）   | 南東           | なし（東の本命殺は五黄殺に隠れる）                         | /houi/2026/5/12 | /houi/2026/5 |
| 六白金星 | 南東（巽宮） | 北東           | 南東=本命殺、北西=本命的殺                                 | /houi/2026/6/12 | /houi/2026/6 |
| 七赤金星 | 中宮         | 北東・北西     | なし（本命殺・本命的殺は盤上に出ない）                     | /houi/2026/7/12 | /houi/2026/7 |
| 八白土星 | 北西（乾宮） | なし           | 北西=本命殺、南東=本命的殺                                 | /houi/2026/8/12 | /houi/2026/8 |
| 九紫火星 | 西（兌宮）   | 北・南西・北西 | なし（西の本命殺は暗剣殺に、東の本命的殺は五黄殺に隠れる） | /houi/2026/9/12 | /houi/2026/9 |

- 月ページは 200 を確認。`noindex, follow` で、サイトマップに無い。
- `/houi/2026/12` は存在しない（リンクしていない）。
- 隠れる表示の順: 五黄殺・暗剣殺・破・本命殺・本命的殺。根拠: https://cloud-palette.com/blog/five-yellow-and-anken-satsu と `/guide/honmei`（五黄土星の重なり）。
- 12月に年盤と月盤の両方で吉になるのは、五黄土星（南東）と七赤金星（北西）だけ。根拠: 各年ページの12月の行、https://cloud-palette.com/blog/spring-2027-moving-directions-by-star
- 2026年の年盤での各星の位置（一白=中宮、二黒=北西、三碧=西、四緑=北東、五黄=南、六白=北、七赤=南西、八白=東、九紫=南東）は、各 `/houi/2026/N` の年盤の回座から取った。

## 3. 星の象意と後天定位（サイト）

象意（`src/lib/kigakuMeanings.ts` および各月ページの説明と一致）:

一白=はじまり・交わり・水／二黒=土台・勤勉・不動産／三碧=発展・音・若さ／四緑=信用・縁・風／五黄=中心・腐敗・破壊／六白=天・主導・完成／七赤=金銭・悦び・言葉／八白=変化・相続・山／九紫=名誉・知性・火

後天定位の方位（https://cloud-palette.com/blog/why-nine-stars-and-that-order）:

一=北、二=南西、三=東、四=南東、五=中央、六=北西、七=西、八=北東、九=南

宮の名前（艮・離・坎・坤・震・巽・乾・兌）は、サイトの用語辞典や方位ページには出てこない。後天八卦の伝統的な呼び方として本文で使い、サイトの表示（北東など）を併記した。宮のテーマ（変化・注目・充電など）は、その宮の定位星の象意から読んだ構成案の仮置きである。

「同会する年盤の星」は、構成案がサイト制作の検算待ちとしているため、運勢の根拠としては本文に入れていない。年盤の同じ方位にどの星が回座しているかは、年ページの事実として確認できるが、「同会」としての解釈は書いていない。

「八方塞がり」はサイトの用語ではない。サイトは「中宮に入る年」「本命殺の方位がない」と説明する（例: https://cloud-palette.com/blog/honmeisatsu-year-board-next-move）。本文ではサイトの言葉を先に書き、一般の呼び方として触れた。

## 4. 行動のヒント（研究。構成案 §5.2.1 の割り振り）

出典の割り当ては、SEO & AEO Desk の構成案 1d0a82e（§5.2.1）に従った。仮置きではない。
書き方: 運勢と研究は分ける。「この星だからこのバイアスが起きる」とは書かない。論文の数字は作らない・転記しない。金融は家計・年末の支出・ボーナスに限り、投資助言にしない。

スタンス（構成案が本人の過去の整理として採ったもの）: 暦や星そのものが結果を左右する力は確かめられていない。一方で、信じた人の行動が変わることは、別の話として測られている。

| 星       | 割り当て（§5.2.1）         | 出典                                                                                                                                                                                                   |
| -------- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 一白水星 | フレッシュスタート効果     | Dai, H., Milkman, K. L., & Riis, J. (2014). The Fresh Start Effect: Temporal Landmarks Motivate Aspirational Behavior. _Management Science_, 60(10), 2563–2582. https://doi.org/10.1287/mnsc.2014.1901 |
| 二黒土星 | アンカリング（係留と調整） | Tversky, A., & Kahneman, D. (1974). Judgment under Uncertainty: Heuristics and Biases. _Science_, 185(4157), 1124–1131. https://doi.org/10.1126/science.185.4157.1124                                  |
| 三碧木星 | 現状維持バイアス           | Samuelson, W., & Zeckhauser, R. (1988). Status Quo Bias in Decision Making. _Journal of Risk and Uncertainty_, 1(1), 7–59. https://doi.org/10.1007/BF00055564                                          |
| 四緑木星 | 計画錯誤                   | Buehler, R., Griffin, D., & Ross, M. (1994). Exploring the “planning fallacy”. _Journal of Personality and Social Psychology_, 67(3), 366–381. https://doi.org/10.1037/0022-3514.67.3.366              |
| 五黄土星 | 実行意図                   | Gollwitzer, P. M. (1999). Implementation Intentions: Strong Effects of Simple Plans. _American Psychologist_, 54(7), 493–503. https://doi.org/10.1037/0003-066X.54.7.493                               |
| 六白金星 | デフォルト効果             | Johnson, E. J., & Goldstein, D. (2003). Do Defaults Save Lives? _Science_, 302(5649), 1338–1339. https://doi.org/10.1126/science.1091721                                                               |
| 七赤金星 | 損失回避／プロスペクト理論 | Kahneman, D., & Tversky, A. (1979). Prospect Theory: An Analysis of Decision under Risk. _Econometrica_, 47(2), 263–291. https://doi.org/10.2307/1914185                                               |
| 八白土星 | 現在バイアス／双曲割引     | Laibson, D. (1997). Golden Eggs and Hyperbolic Discounting. _The Quarterly Journal of Economics_, 112(2), 443–478. https://doi.org/10.1162/003355397555253                                             |
| 九紫火星 | 心の会計                   | Thaler, R. (1985). Mental Accounting and Consumer Choice. _Marketing Science_, 4(3), 199–214. https://doi.org/10.1287/mksc.4.3.199                                                                     |

注: Dai et al.（2014）の中心は新年などを含む時間の目印全般。Thaler（1985）と Laibson（1997）、Tversky & Kahneman（1974）、Samuelson & Zeckhauser（1988）、Gollwitzer（1999）、Kahneman & Tversky（1979）は一般理論・一般実験で、12月固有の結果ではない。Johnson & Goldstein（2003）の論文中の割合は、構成案の指示どおり本文に転記していない。

関連のサイト記事（2026-11-29、HTTPS 200、index, follow）:

- https://cloud-palette.com/blog/is-there-statistical-evidence-for-houi
- https://cloud-palette.com/blog/what-this-tool-can-and-cannot-decide
- https://cloud-palette.com/blog/why-bad-directions-feel-frightening（七赤の損失回避の節からリンク）

## 5. 構成案

- リポジトリ: ishibashm/second-brain
- パス: `05_Handoff/bots/seo-aeo-desk/briefs/2026-11-29-12gatsu-kyusei-unsei.md`
- コミット: 1d0a82e（§5.2.1 の行動のヒント割り振り、ハブの「このシリーズの読み方」、FAQ 1問、Shorts のヒント1点を追加した版）。元の構成は 918234c。

## 6. 確認した内部リンク（2026-11-29、HTTPS 200）

`/houi`、`/houi/2026`、`/houi/2026/1`〜`/9`、`/houi/2026/1/12`〜`/9/12`（noindex）、`/houi/today`、`/guide/honmei`、`/calendar/2026-12`、`/calendar/2027-01`、`/blog/why-nine-stars-and-that-order`、`/blog/five-yellow-and-anken-satsu`、`/blog/spring-2027-moving-directions-by-star`、`/blog/what-is-honmei-teki-satsu`、`/blog/year-board-blocks-a-whole-year`、`/blog/tensha-and-ichiryumanbai-for-moving-day`
