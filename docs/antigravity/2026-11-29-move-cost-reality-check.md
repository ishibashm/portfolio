# 設計書 1：引越し総コスト＆見積もり幅チェック（家賃アンカリング解除＆参照クラス幅表示）

> **文書情報**
> - 作成日: 2026-11-29（JST）／基準: `ishibashm/portfolio` `master` `5bc6e78a`
> - 設計エンジン: Google Antigravity CLI **agy v1.5.19**、モデル **gemini-4-neon-xhigh**（ヘッドレス実行）の下書き
> - 事実確認: Grok Bot が、引用された理論・論文・図書の著者・年・掲載誌と、ファイル名・部品名・数値をリポジトリと照合し、必要な箇所を直した（詳細は [2026-11-29-behavioral-features-fact-check.md](./2026-11-29-behavioral-features-fact-check.md)）
> - 状態: 設計のみ。実装・PR・マージはしていない。占いの効果を科学的に確かめるものではなく、利用者の判断の偏りを減らすための機能案。


## 目的

引越し先の家賃比較では、利用者が「月額家賃（例：月7.5万円）」やヘドニック回帰の「割安 −15%」といった単一の目先の数字に引きずられ（アンカリング）、次の3つを見落としやすい。

1. **初期費用・更新料・通勤負担の累積**：敷金・礼金・仲介手数料・引越し代・更新料・毎月の交通費と通勤時間を足すと、月額家賃が安い物件のほうが2年総額では高くなることがある（現在バイアスによる将来コストの軽視）。
2. **相場モデルの「説明できない幅」**：既存の県別ヘドニック回帰（広さ・築年・駅徒歩の3変数）の決定係数 $R^2$ は、現在の `marketStats.json` では47都道府県で約0.54〜0.80（東京都は約0.70）であり、裏を返せば **県によっては2〜4.5割ほどの価格のばらつきが3変数では説明できていない**（数値は2026-09-13時点の静的データを機械的に確認したもの。実装時は JSON から動的に読み、文章へ固定しない）。「理論家賃より安い＝お得」と一点で断定すると、騒音・日照・構造・周辺環境などの見落としにつながる。
3. **引越し費用・準備期間の楽観見積もり**：自分の個別事情だけを見て「この予算・この日数で終わるはず」と見積もると、繁忙期の業者代上振れや退去費用・二重家賃・手続き遅延で予算や日程が崩れやすい（計画錯誤）。

本機能は、既存の県別市場データと物件入力画面を活かし、**（a）想定居住期間ベースの実質総額・月あたり実質負担、（b）ヘドニック理論家賃とモデルの未説明幅（$1 - R^2$）の正直な提示、（c）外的視点に基づく見落としやすい費用・準備日数の安全幅チェック**を、方位の吉凶とは明確に切り分けて表示する。

---

## 対象のページと部品

### 既存ファイル・部品（このディレクトリで確認済み）
- `src/app/relocation/market/page.tsx`（`MarketAnalyticsPage`）
  - `HedonicFactorTable` セクションの直下に、本機能の「家賃・総コスト試算（見積もり幅つき）」セクションを配置する。
- `src/components/relocation/HedonicFactorTable.tsx`
  - 既存の `prefectures`（`PrefectureStats`：`rent.median`・`rent.p25`・`rent.p75`・`hedonic.beta`・`hedonic.r2`）と `scenarioOf` の構造を参照し、利用者が選んだ県のモデル係数と中央値を新部品へ受け渡す（既存テーブルの計算は変更しない）。
- `src/components/relocation/SpotVerdict.tsx`
  - 住所・駅名・地図ピンで地点を調べた札の下部（既存の `<details>` や「物件のページを控える」付近）に、任意の折りたたみとして簡易版の総コスト試算を置ける導線を設ける。
- `src/components/relocation/CandidateSave.tsx`
  - 既存の「物件情報（任意。賃料・間取りなど）」（`details: ListingDetails`）に入力された賃料・管理費・面積・駅徒歩などを読み取り、保存前に「2年実質負担とモデル参考幅」をプレビュー表示する。保存 API の必須項目は増やさない。
- `src/app/relocation/candidates/page.tsx`（`CandidatesPage`）
  - 保存済み候補を見比べるページ。方位の段階（S〜X）バッジとは視覚的な枠を分けた領域に、登録済みの賃料・条件から算出した2年実質負担の目安を並べる。

### 既存ファイル・部品（import・リンクから存在確認済み。本体はこのディレクトリ外のため実装前に master で確認）
- `/relocation/arbitrage`（`SpotVerdict` と `CandidateSave` が載る親ページ）
- `src/components/relocation/CandidateHistory.tsx`（`src/app/relocation/candidates/page.tsx` から import）
- `src/data/marketStats.json`（`src/app/relocation/market/page.tsx` から import）
- `src/lib/listingDetails.ts`（`SpotVerdict.tsx`・`CandidateSave.tsx` から import）

### 新規作成するファイル・部品
- `src/utils/relocationCostModel.ts`（**新規**・純関数）
  - 想定居住年数ベースの実質総額・月あたり実質負担、月間通勤時間、ヘドニック理論家賃と説明力 $R^2$ に応じた不確実性メモ、見落とし費用・準備日数の安全幅（レンジ）を計算する。`ephemerisEngine.ts` などの暦計算は一切 import しない葉モジュールとする。
- `src/components/relocation/MoveCostRealityCheck.tsx`（**新規**・Client Component）
  - 入力欄、2年実質負担と月額表記の並置カード、ヘドニック理論家賃＋未説明幅バー、計画錯誤チェックリスト（見落としやすい費用・準備期間の安全幅）をまとめて描画する。`/relocation/market` ではフル版、`SpotVerdict` / `CandidateSave` 内ではコンパクト版（`variant="compact"`）として再利用する。
- `src/lib/moveCostDraft.ts`（**新規**）
  - 利用者が試算した条件（家賃・初期費用目安・居住予定年数・片道通勤分など）を端末の `localStorage` に一時保存・復元する薄いラッパー。

---

## 画面に出すもの

### 1. 導入メッセージ（しるべの口調）
- 冒頭（紺枠・淡い背景 `bg-theme-accent-soft` の案内カード、しるべアイコン添え）：
  > 「毎月の家賃だけで比べると、初期費用や更新料、毎日の通勤時間が抜け落ちやすくなります。まずは住み続ける期間ぶんの合計と、データでは説明しきれない幅を並べて見てみませんか。」

### 2. 入力欄（すべて利用者自身の見積もり。既定の個人情報は置かない）
- 対象都道府県（`/relocation/market` では `stats.prefectures` から選択。`SpotVerdict` では逆引き市区町村の県を初期候補にできる）
- 候補の月額家賃＋管理費（円）
- 広さ（㎡）・築年数（年）・最寄り駅徒歩（分）（※ヘドニック比較は任意。空欄なら総額試算だけ動く）
- 想定の居住年数（既定：2年／1〜6年で切替）
- 初期費用の見積もり（敷金・礼金・仲介手数料・前家賃などの合計。分からない人向けに「家賃の○か月分で仮置き」スライダーを用意し、仮置きであることを明記）
- 引越し業者代＋退去・家具などの一時費用（円）
- 更新料の目安（例：2年ごとに家賃1か月分、または0円）
- 片道の通勤・通学時間（分）と月間出社・通学日数（任意）、自己負担の月額交通費（任意）

### 3. 出力ブロック（3枚のカードを横並びまたは縦積み）

#### カードA：目先の月額 vs 想定期間の実質負担（アンカリング・現在バイアス対策）
- 2つの数字を必ず並置する：
  - **表示上の月額**：家賃＋管理費
  - **実質月額（初期費用・引越し・更新料・交通費を按分）**：○.○万円／月（表示上の月額との差：＋○.○万円／月）
  - **想定居住期間（例：2年）の総支払額**：○○○万円
  - **通勤時間の目安**（入力時）：月あたり約○○時間（2年で約○○○時間）
- しるべのひとこと例：
  > 「表示の月額より、月あたり○○円ぶん初期費用や移動費が乗ってきます。別の候補と比べるときは、この『実質月額』と『月の移動時間』で並べると迷いにくいですよ。」

#### カードB：県別ヘドニック参考値と「説明できない幅」（過度な点推定の防止）
- 広さ・築年・駅徒歩が入力され、かつ選択県にモデルがある場合のみ表示（標本不足県では「この県は標本不足のため参考モデルを出せません」と正直に表示）。
- 表示項目：
  - 3変数（広さ・築年・駅徒歩）から算出した理論家賃の目安と乖離率（例：−12% など）
  - **モデルの説明力（$R^2$）と未説明の割合（$1 - R^2$）**：例「この県のモデルで説明できるのは全体の約○割。残りの約○割は、日当たり・構造・設備・周辺環境など3変数以外の要因です。」
  - **県の家賃分布レンジ（p25〜中央値〜p75）**の位置づけバー
  - 既存の `listingSnapshotNote`（`src/lib/listingFreshness.ts`）の出力をそのまま使い、データ時点の断りを出す（日付や文言は固定せず、関数の戻り値に従う。`marketStats.json` の `generatedAt` は 2026-09-13）
- しるべのひとこと例（乖離率が大きくマイナス＝一見「割安」なとき）：
  > 「条件のわりに安く見えても、広さ・築年・駅徒歩の外にある理由（騒音・構造・設備・立地条件など）が価格に出ていることがあります。結論ではなく、内見で確かめるきっかけとして使ってくださいね。」

#### カードC：外的視点（参照クラス）の安全幅チェック（計画錯誤対策）
- 見落としやすい項目のチェックリスト（チェックを外した項目を「未計上の可能性」として注意表示）：
  - 退去時の原状回復・クリーニング費
  - 繁忙期（2〜4月）の引越し料金上振れ
  - 旧居と新居の二重家賃（日割り・解約予告期間）
  - カーテン・照明・家電・通信回線工事などの立ち上げ費
- 予算の予備幅スライダー（例：＋10%〜＋30%の範囲で利用者が選択、既定＋15%）により、**「見積もりそのまま」〜「安全幅込み」のレンジ**で総支払額と準備日数を表示。
- しるべのひとこと例：
  > 「自分の予定どおりに進む前提で見積もると、たいてい少し足りなくなりがちです。あらかじめ『予備幅込みの上限』でも無理なく払えるか、先に確かめておくと安心ですよ。」

### 4. 方位判定との分離表示
- `SpotVerdict` / `CandidateSave` / `/relocation/candidates` に載せるときも、**方位の吉凶（S〜X）と実質月額・総コストを合算した総合スコアは絶対に作らない**。
- カード下部の注記：
  > 「家賃や初期費用は円と時間で確かめられる条件です。方位の吉凶は伝統的な占術の目安であり、科学的に効果が確認されたものではないため、別の枠で並べています。」

### 5. 色の扱い（サイト規則の厳守）
- **使う色**：紺（`text-accent` / `bg-theme-accent-soft` / `var(--chart-primary)`）、金（`text-theme-gold` / `bg-theme-gold-soft`）、無彩色（`text-ink` / `text-ink-muted` / `bg-theme-subtle` / `var(--chart-neutral)`）。
- **使わない色**：**緑（`text-theme-good` 等）と赤（`text-theme-bad` / `text-rose-*` 等）は一切使わない。**「割安」「予算内」を緑にしたり、「割高」「予算超過・未計上注意」を赤にしたりせず、注目や注意喚起は**金（`text-theme-gold` / `bg-theme-gold-soft`）と紺の強調**だけで表現する。緑と赤は既存の吉凶判定表示専用に保つ。

---

## 計算の考え方

**重要：この機能は占いの精度を上げるものではない。** 方位や日取りの判定コード（`src/utils/ephemerisEngine.ts` 等）には一切触れず、利用者が入力した家賃・費用・移動時間と既存の賃貸市場統計から、判断時の認知バイアスを減らし見積もりの不確実性を正直に示す計算だけを行う。

### 根拠とする理論と研究
1. **アンカリング（係留と調整）**
   - 著者・年・出典：Tversky, A., & Kahneman, D. (1974). Judgment under uncertainty: Heuristics and biases. *Science*, 185(4157), 1124–1131.
   - 設計への反映：最初に目に入る「月額家賃」が基準点（アンカー）になり、初期費用や更新料・交通費の調整が不十分になりやすい。月額表記と並べて「想定居住期間の実質月額・総額」を同じ視覚比重で提示し、単一アンカーへの依存を弱める。
2. **現在バイアス・双曲割引**
   - 著者・年・出典：Laibson, D. (1997). Golden eggs and hyperbolic discounting. *The Quarterly Journal of Economics*, 112(2), 443–478.
   - 設計への反映：目の前の支払いと将来の累積支出・日々の通勤負担を非対称に評価しがち（あるいは逆に初期費用だけ避けて高い月額を選ぶなど時間軸が歪む）。現在の一時支出と将来の継続支出を同一の時間窓（$M$ か月）へ展開して比較可能にする。
3. **参照クラス予測（外的視点）**
   - 著者・年・出典：Kahneman, D., & Tversky, A. (1979). Intuitive prediction: Biases and corrective procedures. *TIMS Studies in Management Science*, 12, 313–327；Flyvbjerg, B. (2006). From Nobel Prize to project management: Getting risks right. *Project Management Journal*, 37(3), 5–15.
   - 設計への反映：個別物件への主観（内的視点）だけで「お得」「予算内」と決めつけず、同県の家賃分布（p25〜p75・中央値）および3変数ヘドニック回帰という外的参照クラスに当てて位置を確認し、同時にモデルが説明できない分散の割合（$1 - R^2$）を明示する。
4. **計画錯誤**
   - 著者・年・出典：Kahneman, D., & Tversky, A. (1979). Intuitive prediction: Biases and corrective procedures（上と同じ論文）；Buehler, R., Griffin, D., & Ross, M. (1994). Exploring the "planning fallacy": Why people underestimate their task completion times. *Journal of Personality and Social Psychology*, 67(3), 366–381.
   - 設計への反映：自分の作業時間や予算を最良シナリオ前提で過小評価しやすいため、見落としやすい費用項目のチェックリストと、利用者自身が調整できる予備幅レンジを必ず併記する（※特定の「全国平均○%超過」といった裏づけの取れない固定統計値は捏造せず、利用者が安全余裕を明示的に設定する形にする）。

### 計算式（すべてクライアント側の単純算術）
1. **実質総額・実質月額**
   - 居住年数 $Y$（月数 $M = 12Y$）、月額家賃 $R$、管理費 $F_{\text{mgmt}}$、初期費用 $C_{\text{init}}$、引越し・一時費 $C_{\text{move}}$、更新回数 $k = \max(0, \lfloor (Y - 1) / 2 \rfloor)$ と1回あたり更新料 $C_{\text{renew1}}$、自己負担交通費月額 $C_{\text{commute}}$ に対し：
     $$C_{\text{total}} = (R + F_{\text{mgmt}} + C_{\text{commute}}) \cdot M + C_{\text{init}} + C_{\text{move}} + k \cdot C_{\text{renew1}}$$
     $$C_{\text{eff}} = \frac{C_{\text{total}}}{M}$$
2. **安全幅つきレンジ（計画錯誤対策）**
   - 利用者が選ぶ予備率 $u \in [0, 0.30]$（既定 $0.15$）を、変動しやすい一時費用（初期費用・引越し代・立ち上げ費）と準備日数 $D_{\text{est}}$ に適用する：
     $$C_{\text{total,high}} = C_{\text{total}} + u \cdot (C_{\text{init}} + C_{\text{move}}), \qquad D_{\text{high}} = \lceil D_{\text{est}} \cdot (1 + u) \rceil$$
3. **月間通勤時間**
   - 片道分数 $t_{\text{oneway}}$、月間出社・通学日数 $d_{\text{work}}$ に対し：
     $$T_{\text{month}} = \frac{2 \cdot t_{\text{oneway}} \cdot d_{\text{work}}}{60} \text{（時間／月）}$$
4. **ヘドニック理論家賃と乖離率（既存モデルの読み取り）**
   - 既存 `marketStats.json` の県別係数 $\beta = [\beta_0, \beta_{\text{size}}, \beta_{\text{age}}, \beta_{\text{station}}]$（目的変数は $\log(\text{家賃＋管理費})$、既存 `HedonicFactorTable.tsx` および `blog/how-we-analyze-the-rental-market.md` と同一仕様）をそのまま使う：
     $$\hat{y} = \beta_0 + \beta_{\text{size}} \log(\text{area}) + \beta_{\text{age}} \cdot \text{age} + \beta_{\text{station}} \cdot \text{walk}$$
     $$\widehat{\text{rent}} = \exp(\hat{y}), \qquad \delta = \frac{R + F_{\text{mgmt}}}{\widehat{\text{rent}}} - 1$$
   - あわせて決定係数 $R^2$ から未説明割合 $1 - R^2$ を算出し、モデル単体では判断しきれない幅の存在を並記する。

---

## 必要なデータ

### 既存データで足りるか
- **既存データで足りる**。
  - `src/data/marketStats.json`（県別の `rent.p10/p25/median/p75/p90`、`hedonic.beta`、`hedonic.r2`、`n`）はすでに `src/app/relocation/market/page.tsx` に静的バンドルされている。
  - 最新の賃料推移は既存の `src/data/estatRent.json`（`OfficialRentSection`）が毎月更新しているため、その注記方針と整合させる。
  - 新規の外部データ取得・スクレイピング・有料APIは一切不要。

### 個人入力の保存の扱い
- 試算フォームの入力値（家賃・初期費用目安・居住予定年数・通勤時間など）は、**端末の `localStorage`（例：`cp_move_cost_draft_v1`）のみに保存**し、サーバーへは送信しない。
- `CandidateSave.tsx` 経由でログイン済み利用者が候補を保存する場合は、既存の `ListingDetails` フィールド（賃料・管理費・面積・駅徒歩など）をそのまま再利用し、DBスキーマ変更や追加の個人情報保存は行わない。
- 画面の入力例・プレースホルダには実在の人物の住所・生年月日・勤務先を使わない。

---

## 実装の大きさ

- **変更・新規ファイル数の見込み**：計 6〜8ファイル
  - 新規 3ファイル：`src/utils/relocationCostModel.ts`、`src/components/relocation/MoveCostRealityCheck.tsx`、`src/lib/moveCostDraft.ts`
  - 既存変更 3〜5ファイル：`src/app/relocation/market/page.tsx`、`src/components/relocation/SpotVerdict.tsx`、`src/components/relocation/CandidateSave.tsx`、`src/app/relocation/candidates/page.tsx`（および `CandidateHistory.tsx`）
- **工数の目安**：中（約 2〜4人日。純関数・テスト 0.5〜1日、UI部品と各画面への組み込み 1〜2日、表示確認・レスポンシブ確認 0.5〜1日）
- **サーバー負荷・費用**：計算はすべてクライアント側で完了し、既存静的JSONのみを参照する。追加のAPIリクエスト・DBクエリ・外部有料サービスは発生せず、**追加サーバー負荷・追加費用は 0円**（月数千円の予算を圧迫しない）。

---

## テストの考え方

1. **純関数ユニットテスト（`relocationCostModel.ts`）**
   - 境界値：家賃 0円、居住年数 1年（更新料0回） vs 2年（更新料0回または1回の定義統一） vs 4年、専有面積 0以下・負の築年数・NaN 入力時の安全なフォールバック。
   - 既知の係数でのヘドニック理論家賃・乖離率の検算（`HedonicFactorTable.tsx` の `scenarioOf` と同じ `beta` の並び順 `[定数, log(面積), 築年, 駅徒歩]` であることを固定テストで確認）。
   - 標本不足県（`hedonic === null`）のとき例外を出さず「モデルなし」として総額試算だけ動くこと。
2. **設計ポリシー不変条件テスト**
   - `relocationCostModel.ts` と `MoveCostRealityCheck.tsx` が `ephemerisEngine.ts` を import していないこと（バンドル肥大防止と「判定は作らない」原則の機械的確認）。
   - `MoveCostRealityCheck.tsx` 内に緑・赤の装飾クラス（`text-theme-good`, `text-theme-bad`, `emerald`, `rose`, `green`, `red` 等）が含まれないこと。
   - 方位の吉凶と家賃を合算した単一スコアが存在しないこと。
3. **UI・表示確認テスト**
   - `listingSnapshotNote` の出力（データ時点の断り）が、ヘドニック参考値カードに必ず表示されること（日付は固定せず、関数の戻り値と一致することを確かめる）。
   - `localStorage` が使えない環境（シークレットモードや破損JSON）でも試算が落ちずに動作すること。

---

## 既存ブログ記事とのつながり

本機能のカード下部・補足リンクから、以下の既存公開記事へ直接リンクする。

- [家賃相場をどう出しているか — 91万件のデータと3つの分析](/blog/how-we-analyze-the-rental-market)
  - 中央値・四分位（p25〜p75）、ヘドニック回帰の式・決定係数 $R^2$、残差が「結論ではなく確かめる出発点」である理由への解説導線。
- [方位や九星に統計的な裏づけはあるのか。「占いは統計学」が成り立たない理由](/blog/is-there-statistical-evidence-for-houi)
  - 「家賃の差は検証でき、方位の吉凶は検証されていないため同じ重さで扱わない」という本機能の設計理由への導線。
- [この道具で決められること、決められないこと。365日×8方位を数えてみた](/blog/what-this-tool-can-and-cannot-decide)
  - 家賃・契約条件・通勤時間など、方位の判定とは別に確認すべき現実条件の全体像への導線。

---

## 要確認

- **`src/data/marketStats.json` の県別フィールド詳細**：このコンテキストディレクトリには JSON 本体が含まれていないため、`hedonic` オブジェクト内に残差標準誤差（RMSE / $\sigma$）が含まれるか master で確認が必要。含まれない場合は無理に予測区間を仮定せず、既存の `r2`（未説明割合 $1 - R^2$）と `rent.p25〜p75` の表示に留めるのが安全。
- **`src/app/relocation/arbitrage/page.tsx` および `src/components/relocation/CandidateHistory.tsx` の実構造**：いずれもこのディレクトリ内の他ファイルからの import／リンクで実在を確認したが、ソース本体はこのディレクトリに未収録のため、master でカードレイアウト・幅・折り畳み位置を確認する必要がある。
- **`src/lib/listingDetails.ts` の正確なフィールド一覧**：`CandidateSave.tsx` で `floorAreaM2` などが参照されていることは確認できたが、賃料・管理費・築年数・駅徒歩分の正確なキー名と単位（円か万円か）を master で確認して `MoveCostRealityCheck` と連動させる。
- **更新料の発生タイミング定義**：日本の賃貸慣行では「2年契約の満了時（2年を超えて住むとき）」に発生することが多いため、ちょうど2年居住時の更新回数を 0回とするか 1回（任意切替）とするか、UI上の説明文と既定値を実装前に最終確認する。
