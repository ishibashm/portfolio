# 設計書 2：凶方位の「基準率」分解＆満足化フィルター（怖さの構造整理と選択過多の解消）

> **文書情報**
> - 作成日: 2026-11-29（JST）／基準: `ishibashm/portfolio` `master` `5bc6e78a`
> - 設計エンジン: Google Antigravity CLI **agy v1.5.19**、モデル **gemini-4-neon-xhigh**（ヘッドレス実行）の下書き
> - 事実確認: Grok Bot が、引用された理論・論文・図書の著者・年・掲載誌と、ファイル名・部品名・数値をリポジトリと照合し、必要な箇所を直した（詳細は [2026-11-29-behavioral-features-fact-check.md](./2026-11-29-behavioral-features-fact-check.md)）
> - 状態: 設計のみ。実装・PR・マージはしていない。占いの効果を科学的に確かめるものではなく、利用者の判断の偏りを減らすための機能案。


## 目的

このサイトの既存実測（`blog/what-this-tool-can-and-cannot-decide.md`・`blog/why-bad-directions-feel-frightening.md`）が明らかにしているとおり、365日×8方位の **83〜88%が大凶（X）** に分類され、公開記事のかなりの割合が「凶方位が怖い」「もう動いてしまった」という不安に応える内容になっている。この怖さは「危険が多い」からではなく、次の認知の偏りによって強められている。

1. **基準率の無視（Base-Rate Neglect）と損失回避**：年盤の規則上、五黄殺・暗剣殺・歳破で誰にとっても2〜3方位が最初から塞がり、さらに本命殺・的殺で2方位が塞がるため、もともと候補は4〜5方位しか残らない。同じ年盤の凶が365日ぶん数え直される構造を知らないまま赤い X の海を見ると、「自分だけが特別に危険な年なのでは」と感じやすい。
2. **選択過多（Choice Overload）と最大化による麻痺**：`src/components/relocation/AuspiciousDayFinder.tsx` のコメントにも記録されているとおり、12か月を走査すると1方位で99日、8方位で500日超の表になり「日付が並んでいるだけでは決められない」。逆に「三盤吉（S）＋天赦日＋大安＋土日」と完璧を求めすぎると候補が0日になり、現実の引越し予定と衝突して身動きが取れなくなる。

本機能は既存の判定ロジックには一切触れず（`判定は作らない`）、**（a）凶の割合を「誰にでも同じ盤の凶」と「生年月日との組み合わせ」に分解して見せる基準率パネル**と、**（b）現実の制約（締切・曜日）を先に掛けて「凶なし（C以上）」から無理のない3〜5候補を提示し、条件を厳しくしたときの候補減少を可視化する満足化フィルター**を追加する。

---

## 対象のページと部品

### 既存ファイル・部品（このディレクトリで確認済み）
- `src/app/relocation/timing/page.tsx`（`TimingAnalyticsPage`）
  - 走査完了後の「段階の構成比」およびヒートマップの上部に、本機能の**基準率分解パネル**を配置する。また「動ける日（方位を決める前に）」から日取りを絞る際に、現実条件（締切日・曜日）での絞り込みと減少カウンターを連動させる。
- `src/components/relocation/AuspiciousDayFinder.tsx`（`/calendar` に配置）
  - 既存の `DayFilter`（曜日・月・縁起日・天中殺・三盤吉S）と `INITIAL_ROWS = 8` の上に、**満足化モード（「現実の条件から先に絞る」）**と**条件ごとの候補減少ファネル**を組み込む。既定では従来方針（「黙って切らない」）を守り、上位3〜5候補を整理して見せつつ残件ボタンで全件展開できるようにする。
- `src/app/calendar/page.tsx`（`CalendarPage`）
  - `AuspiciousDayFinder` 付近に「凶が多く見える仕組み」への短い注記と解説記事リンクを添える。
- `src/app/houi/relocation-calendar/page.tsx`（`RelocationCalendarPage`）
  - 既存の集計行（`totalDays` / `windowsCount` / `allDirectionsBadDays` / `tenchusatsuDays`）の直下に、基準率の読み解き（全方位凶の日が一定数出る構造と「動かない」選択肢の位置づけ）を簡潔に表示する。
- `src/app/houi/page.tsx`
  - すでに計算している `sharedBadText`（今年の年盤で本命星に関係なく塞がる五黄殺・暗剣殺・歳破）の近くに、「8方位のうち何方位が最初から全員共通で塞がっているか」を紺・灰の簡易インジケータで示す。
- `src/lib/kigakuContent.ts`・`src/utils/ephemerisEngine.ts`・`src/utils/dayTier.ts`
  - 既存の判定コード・定数（`NOISE_GOU`, `NOISE_ANKEN`, `NOISE_HA`, `NOISE_DOYOU`, `NOISE_HONMEI`, `NOISE_TEKI`, `NOISE_GETSUMEI`, `NOISE_GETSUTEKI`, `NOISE_VOID` および `DayTier`）は**参照のみで一切変更しない**。

### 既存ファイル・部品（import・API呼び出しから存在確認済み。本体はこのディレクトリ外のため実装前に master で確認）
- `src/app/api/relocation/auspicious-days/route.ts`（`timing/page.tsx` と `AuspiciousDayFinder.tsx` が呼び出す API）
- `src/utils/auspiciousDayFilter.ts`（`AuspiciousDayFinder.tsx` から import）
- `src/data/calendarClimatology.json`（`timing/page.tsx` から import）

### 新規作成するファイル・部品
- `src/utils/baseRateBreakdown.ts`（**新規**・純関数）
  - 既存の判定コード群を「誰にでも同じ盤の凶（`NOISE_GOU`, `NOISE_ANKEN`, `NOISE_HA`, `NOISE_DOYOU`）」「生年月日との組み合わせによる凶（`NOISE_HONMEI`, `NOISE_TEKI`, `NOISE_GETSUMEI`, `NOISE_GETSUTEKI`, `NOISE_VOID`）」「両方が重なる凶」に分類し、比率・年盤固定方位数・全方位凶日数を集計する。
- `src/utils/satisficingFilter.ts`（**新規**・純関数）
  - 走査済みの候補日配列（`AuspiciousDayFinder` の `summaries` 等）を受け取り、利用者の現実制約（開始日〜締切日・曜日）を先に適用したうえで、段階水準（凶なし C 以上 → 吉あり B 以上 → 三盤吉 S のみ → 縁起日追加）ごとの残存候補日数をファネル集計し、先頭 $k$ 件（既定 3〜5 件）を抽出する。
- `src/components/relocation/BaseRateExplainerCard.tsx`（**新規**・表示部品）
  - 基準率の分解バーと、しるべによる落ち着いた解説を表示する。`/relocation/timing`・`/houi/relocation-calendar`・`/houi` で再利用する。
- `src/components/relocation/SatisficingDatePicker.tsx`（**新規**・Client Component）
  - `AuspiciousDayFinder.tsx` に組み込む「現実の条件から先に絞る」操作欄、条件厳格化ファネル（減少カウンター）、上位候補カードを描画する。

---

## 画面に出すもの

### 1. 基準率分解パネル（`/relocation/timing`・`/houi/relocation-calendar`・`/houi`）
- **構成要素**：
  1. 走査期間全体の基準率サマリー（例：「走査した○日×8方位のうち、避ける方位（X）は○%。このうち○%は**誰にとっても同じ盤の配置**（五黄殺・暗剣殺・破・土用殺）だけで決まっています。」）
  2. 内訳バー（横1本の積み上げバー：紺＝誰にでも同じ盤の凶だけ／金＝生年月日との組み合わせだけ／濃灰＝両方の重なり）
  3. 年盤の固定状況（例：「年盤の段階で8方位のうち○方位が塞がるため、残りの○方位の中で月・日を待つ構造です」）
  4. 「見送る」の位置づけ（例：「どの方位もXになる日が○日あります。その日は『動かない・時期をずらす』という選択肢がそのまま出ています。」）
- **しるべの口調の文言例**：
  > 「表に凶が多く並ぶと少し驚きますよね。でも、数が多いことは危険が多いという意味ではありません。年盤の規則で誰にとっても最初から2〜3方位が塞がり、同じ理由が毎日ぶん数え直されているため、もともと選べる候補が少ない仕組みなんです。」
  - `directionFilterMode` が「環境要因のみ」「天中殺のみ」など一部の層だけを見ている場合は、そのモードに合わせて文言を自動切替する（例：「いまは『環境要因のみ』を見ているため、表示されている凶はすべて誰にとっても同じ盤の配置です」）。

### 2. 満足化フィルター＆条件減少カウンター（`/calendar` の `AuspiciousDayFinder`）
- **手順を逆転した2ステップUI**：
  - **ステップ1（先に現実の都合を入れる）**：
    - 動ける期限（例：「3か月以内」「半年以内」「具体的な締切日」）
    - 動ける曜日（すべて／土日だけ／平日だけ）
    - 行き先の方位が決まっているか（全方位から探す／決まっている方位だけ）
  - **ステップ2（妥協ライン＝希求水準を選ぶ。既定は「凶なし C 以上」）**：
    - 「凶が入らない日（C以上・おすすめ初期値）」／「吉が1盤以上（B以上）」／「三盤吉（S）だけ」
    - オプション：「天中殺の日は外す」「縁起日（天赦日・一粒万倍日・大安）も重ねる」
- **条件を厳しくしたときの減少カウンター（紺色の横棒ファネル）**：
  - 例（数値は画面上の走査結果から動的算出）：
    - 走査範囲の全日数：180日
    - ① 現実の都合（締切・曜日）を満たす日：42日
    - ② 凶が入らない日（C以上）：18日
    - ③ 吉が1盤以上（B以上）：7日
    - ④ 三盤吉（S）だけ：2日
    - ⑤ さらに縁起日を重ねる：0日
- **上位候補の提示（「黙って切らない」原則の両立）**：
  - 選んだ条件を満たす候補のうち、直近の **3〜5日** を「まずはこの候補から見比べる」カードに整理して出す。
  - 残件がある場合は必ず「条件に合う残り○日をすべて表示」ボタンを置き、従来の詳細テーブルと完全に行き来できる。
- **しるべの口調の文言例**：
  - 候補が多すぎるとき：
    > 「候補が○○日もあると、かえって迷ってしまいますよね。まずお仕事や契約の都合を先に絞って、『凶が入らない日（C以上）』の直近3候補から見てみませんか。」
  - 条件を重ねすぎて0日になったとき：
    > 「条件を全部そろえようとすると候補が0日になってしまいました。上の表のとおり『凶なし（C以上）』まで緩めると○○日見つかります。現実の予定や引越し料金の都合と合わせて、無理のないラインを選んでくださいね。」

### 3. 色の扱い（サイト規則の厳守）
- 既存のヒートマップや `DayTierChip` の緑（吉）・赤（凶）は、吉凶判定の表示専用としてそのまま維持する。
- **新設の基準率分解パネル・内訳バー・減少ファネル・満足化モードの選択UI・しるべ案内には、緑と赤を一切使わない。**
  - 紺（`var(--chart-primary)` / `text-accent` / `bg-theme-accent-soft`）：誰にでも同じ盤の凶、現実条件の棒、選択中のボタン
  - 金（`text-theme-gold` / `bg-theme-gold-soft`）：生年月日との組み合わせ、条件を厳しくしすぎたときの注意喚起
  - 無彩色（`var(--chart-neutral)` / `text-ink-muted` / `bg-theme-subtle`）：両方の重なり、補助テキスト

---

## 計算の考え方

**重要：この機能は占いの精度を上げるものではない。** 既存の判定エンジンが出力する吉凶や段階（S〜X）は1文字も変更せず、結果の母数・内訳（基準率）と絞り込み条件のトレードオフを透明に計算することで、過度な不安と選択麻痺を減らす。

### 根拠とする理論と研究
1. **基準率とベイズ的見方**
   - 著者・年・出典：Bayes, T. (1763) (communicated by R. Price). An essay towards solving a problem in the doctrine of chances. *Philosophical Transactions of the Royal Society of London*, 53, 370–418；Kahneman, D., & Tversky, A. (1973). On the psychology of prediction. *Psychological Review*, 80(4), 237–251.
   - 設計への反映：あるラベルが付いたとき、それがどの程度「珍しい事態」なのかは母集団における事前比率（基準率）抜きには解釈できない。Kahneman & Tversky (1973) が示したとおり、人は基準率を無視して個別の印象的な情報（例：「あなたの本命的殺」）に飛びつきやすい。走査空間全体（日数×8方位）における X の基準率 $P(X)$ と、誰にでも同じ要因の寄与率を明示することで、個別ラベルの過剰解釈を防ぐ。
2. **プロスペクト理論・損失回避とフレーミング効果**
   - 著者・年・出典：Kahneman, D., & Tversky, A. (1979). Prospect theory: An analysis of decision under risk. *Econometrica*, 47(2), 263–291；Tversky, A., & Kahneman, D. (1981). The framing of decisions and the psychology of choice. *Science*, 211(4481), 453–458.
   - 設計への反映：人は同じ大きさの利得より損失を強く忌避し、また同じ構造でも「8割以上が危険」という損失フレームで提示されると回避行動・不安が強く誘発される。凶判定を隠すのではなく、事実のまま「年盤による事前制約の結果として選択肢が少ない構造」「動かないも通常の結論」という中立的な構造フレームを添える。
3. **選択過多（Choice Overload）**
   - 著者・年・出典：Iyengar, S. S., & Lepper, M. R. (2000). When choice is demotivating: Can one desire too much of a good thing? *Journal of Personality and Social Psychology*, 79(6), 995–1006.
   - 注意（効果の大きさについて）：選択過多の効果は一貫して再現されているわけではない。Scheibehenne, B., Greifeneder, R., & Todd, P. M. (2010). Can there ever be too many options? A meta-analytic review of choice overload. *Journal of Consumer Research*, 37(3), 409–425. は、50件の実験を統合して平均効果がほぼゼロで、起きる条件（選択肢の構造の複雑さ、決断の難しさ、選好の明確さなど）に左右されると報告している。このため本機能は「選択肢が多いと必ず迷う」と断定せず、候補が多いときに先頭の3〜5件から見比べられる**選択肢の整理**として、全件も見られる形で提供する。
   - 設計への反映：選択肢が多すぎる環境（例：12か月走査で500日超）では決定意欲の低下や先延ばし・選択後の納得感低下が起きやすい。最初に現実条件で母数を絞り、直近 3〜5 候補を先頭提示して認知負荷を抑える。
4. **満足化（Satisficing）**
   - 著者・年・出典：Simon, H. A. (1956). Rational choice and the structure of the environment. *Psychological Review*, 63(2), 129–138.
   - 設計への反映：限られた時間・認知資源の下では、全条件の最適解（三盤吉＋天赦日＋大安＋土日など）を探索するより、「現実条件を満たし、かつ許容できる希求水準（例：凶なし C 以上）を満たす案」を採用するほうが合理的である。条件ごとの残存数ファネルを見せることで、利用者が自分で納得のいく希求水準を選べるようにする。

### 計算式
1. **凶の基準率分解（走査空間 $N_{\text{all}} = D \times 8$）**
   - 共通凶集合 $S_{\text{shared}} = \{\text{NOISE\_GOU}, \text{NOISE\_ANKEN}, \text{NOISE\_HA}, \text{NOISE\_DOYOU}\}$
   - 個人紐づけ凶集合 $S_{\text{personal}} = \{\text{NOISE\_HONMEI}, \text{NOISE\_TEKI}, \text{NOISE\_GETSUMEI}, \text{NOISE\_GETSUTEKI}, \text{NOISE\_VOID}\}$
   - 各セル $(d, \text{dir})$ が段階 X のとき、年盤・月盤・日盤・土用殺の要因を集合 $E(d, \text{dir})$ として排他的に3分類する：
     - 共通のみ：$E \cap S_{\text{shared}} \neq \emptyset \land E \cap S_{\text{personal}} = \emptyset$（件数 $N_{\text{shared}}$）
     - 個人紐づけのみ：$E \cap S_{\text{shared}} = \emptyset \land E \cap S_{\text{personal}} \neq \emptyset$（件数 $N_{\text{personal}}$）
     - 両方：$E \cap S_{\text{shared}} \neq \emptyset \land E \cap S_{\text{personal}} \neq \emptyset$（件数 $N_{\text{both}}$）
   - 全体の X 比率 $r_X = \frac{N_X}{N_{\text{all}}}$、共通のみの割合 $\frac{N_{\text{shared}}}{N_X}$、個人紐づけを含む割合 $\frac{N_{\text{personal}} + N_{\text{both}}}{N_X}$。
2. **満足化ファネル（単調減少の条件連鎖）**
   - 走査期間（`from`〜`to`）の全暦日集合 $U$ に対し、まず現実制約フィルタ $f_{\text{real}}$（締切日・曜日）をクライアント側で適用した暦日集合 $U_1 = f_{\text{real}}(U)$ を求める。
   - 次に、`AuspiciousDayFinder` が既存 API（`scope=noBad`）から受け取る凶なし候補日（対象方位または全方位の和集合）を $U_1$ と突き合わせ、段階と暦注を順に厳格化する：
     - $U_2 = \{d \in U_1 \mid \text{指定方位に段階 S〜C の日がある}\}$（凶なし）
     - $U_3 = \{d \in U_2 \mid \text{段階 S〜B の日がある}\}$（吉あり）
     - $U_4 = \{d \in U_3 \mid \text{段階 S の日がある}\}$（三盤吉のみ）
     - $U_5 = \{d \in U_4 \mid d\text{ に縁起日タグあり}\}$
   - 必ず $|U| \ge |U_1| \ge |U_2| \ge |U_3| \ge |U_4| \ge |U_5|$ が成り立つ（天中殺除外トグルを ON にした場合は $U_2$ 以降に `blockedByTenchusatsu === false` を適用する）。

---

### 既存記事の実測値との整合（実装時に必ず照合する）
- `blog/why-bad-directions-feel-frightening.md` は、2026-10-01〜2027-09-30 の365日×8方位・東京駅の経度・天中殺「厳格」・絞り込み既定で、4つの架空の生年月日について大凶（X）を数え、「自分に紐づく理由を含む」割合を 62.9〜72.5%、「誰にでも同じ理由だけ」を 27.5〜37.1% と報告している。基準率パネルの分類は、この記事の分類（誰にでも同じ凶＝五黄殺・暗剣殺・破・土用殺／自分に紐づく凶＝本命殺・本命的殺・天中殺方位・月命殺・月命的殺）と**同じ定義**にそろえ、画面の数字が記事の数字と矛盾しないことをテストで確かめる。
- ただし判定コード（`gradeForPurpose`）では土用殺は段階 D、五大凶殺が X である。記事と画面で「凶」の数え方が食い違わないよう、パネルでは「どの段階を数えているか」を必ず併記する（要確認の項を参照）。

## 必要なデータ

### 既存データで足りるか
- **`/calendar`（`AuspiciousDayFinder.tsx`）の満足化フィルター＆ファネル**：すでに `/api/relocation/auspicious-days`（`scope=noBad`）から受け取っている `summaries`（各日の `date`, `weekday`, `tier`, `tags`, `blockedByTenchusatsu`）だけで **100% 計算可能**。新規API・DBは不要。
- **`/houi`・`/houi/relocation-calendar` の基準率表示**：`/houi` は既存の `getYearDirections` の戻り値、`/houi/relocation-calendar` は既存の `result.payload.summary` だけで完結。
- **`/relocation/timing` の共通凶 vs 個人凶分解**：`/api/relocation/auspicious-days?mode=timeline` のサーバー側ループ内で既に各層の `VectorStatus` を算出しているため、応答 JSON に軽量な集計オブジェクト `badBreakdown`（整数5項目のみ、約100バイト）を添えるだけで完結する（既存の `days` 配列構造は壊さず後方互換を保つ）。
- 新規の外部データやDBテーブルは一切不要。

### 個人入力の保存の扱い
- 満足化フィルターで入力する「希望締切日」「曜日」「希求水準（C以上／B以上／Sのみ）」は、画面内 state または端末ローカルの `localStorage`（既存の `timingViewState` と同じ扱い）のみに保持し、サーバーへ送信・保存しない。
- 生年月日・座標の扱いは既存画面の設計（`ActiveProfileBadge`・`localStorage`・オプトイン設定）をそのまま踏襲し、新しい個人識別情報は増やさない。

---

## 実装の大きさ

- **変更・新規ファイル数の見込み**：計 8〜9ファイル
  - 新規 4ファイル：`src/utils/baseRateBreakdown.ts`、`src/utils/satisficingFilter.ts`、`src/components/relocation/BaseRateExplainerCard.tsx`、`src/components/relocation/SatisficingDatePicker.tsx`
  - 既存変更 4〜5ファイル：`src/app/relocation/timing/page.tsx`、`src/components/relocation/AuspiciousDayFinder.tsx`、`src/app/houi/relocation-calendar/page.tsx`、`src/app/houi/page.tsx`、（共通凶・個人凶の整数カウンタ追加のため）`src/app/api/relocation/auspicious-days/route.ts`
- **工数の目安**：小〜中（約 1.5〜3人日。純関数とAPI集計 0.5〜1日、表示部品と各画面統合 1〜1.5日、テストと文言点検 0.5日）
- **サーバー負荷・費用**：既存走査ループ内の整数カウント追加のみ（計算時間増加は1リクエストあたり1ms未満）。満足化フィルターはクライアント側で最大約800日の配列を走査するだけ。有料AI・追加インフラは不要で、**追加費用は 0円**。

---

## テストの考え方

1. **基準率分解の網羅・整合テスト（`baseRateBreakdown.ts`）**
   - `ephemerisEngine.ts` が返しうる全 `NOISE_*` コードが「共通」または「個人紐づけ」に分類され、未分類の X が 0 件（$N_{\text{shared}} + N_{\text{personal}} + N_{\text{both}} = N_X$）になることを検証。
   - `directionFilterMode` ごと（`composite` / `environmental` / `personal_kigaku` / `personal_bazi` 等）の極端ケース（例：`environmental` では個人紐づけが常に0%）でゼロ除算や矛盾文言が出ないこと。
2. **満足化ファネルの不変条件テスト（`satisficingFilter.ts`）**
   - 任意の入力データに対し、ステップごとの件数が必ず広義単調減少（$|U| \ge |U_1| \ge \dots \ge |U_5|$）すること。
   - 候補が 0 件になる条件でもエラーにならず、直前の 1 件以上残る緩和段階を正しく案内できること。
   - 上位 3〜5 件の表示後、「すべて表示」で従来の全件と一致し、1件も黙って落ちていないこと。
3. **既存判定の非改変・配色テスト**
   - `/api/relocation/auspicious-days` の既存フィールド（`days`, `summaries`, `tiers`, `honmeiStar`）が変更前後で完全一致すること。
   - 新設部品（`BaseRateExplainerCard.tsx`, `SatisficingDatePicker.tsx`）のクラス名に緑・赤の装飾指定が混入していないこと。

---

## 既存ブログ記事とのつながり

- [凶方位が怖いのはなぜか。凶の理由を「誰にでも同じ」と「自分だけ」に分けて数えた](/blog/why-bad-directions-feel-frightening)
  - 基準率分解パネルの「なぜそう分けて見るのか」の詳しい背景と4人分の実測表へリンク。
- [この道具で決められること、決められないこと。365日×8方位を数えてみた](/blog/what-this-tool-can-and-cannot-decide)
  - 83〜88%がXになる仕組みと、「動かない（見送る）」を出力する設計思想へリンク。
- [方位や九星に統計的な裏づけはあるのか。「占いは統計学」が成り立たない理由](/blog/is-there-statistical-evidence-for-houi)
  - 占いの判定が科学的保証ではないことの確認導線。
- [75日後の吉方位への移動で、最初の凶方位は相殺される？](/blog/does-a-lucky-move-cancel-an-unlucky-move)
  - 凶の多さに不安を感じて「あとから別の移動で帳消しにしよう」と考えた利用者向けの落ち着き導線。

---

## 要確認

- **`src/app/api/relocation/auspicious-days/route.ts` の実コード**：このコンテキストディレクトリに未収録のため、`mode=timeline` の応答に `badBreakdown` カウンタを追加する際、既存のキャッシュや型定義・テスト（`timingReport` 等）に影響が出ないか master で確認が必要。もし API 変更を最小化したい場合は、まず `timing/page.tsx` の既存 `days` から算出できる「X比率・年盤固定方位数・全方位凶日数」だけで初期リリースし、共通凶 vs 個人凶の分解を第2段階で API 拡張する分割も取れる。
- **土用殺（`NOISE_DOYOU`）の段階扱い**：`SpotVerdict.tsx` のコメントでは `finalVectors` に `NOISE_DOYOU` が乗る際に段階 X 相当として扱われる言及がある一方、`src/utils/tripPurpose.ts` の `gradeForPurpose` では土用殺を段階 D と判定している。`baseRateBreakdown.ts` の分類対象（段階 X のみか、D の土用殺も含めるか）を `route.ts` の実装と `blog/why-bad-directions-feel-frightening.md` の集計条件に揃えて master で最終確認する。
- **`src/utils/auspiciousDayFilter.ts` の既存実装**：`AuspiciousDayFinder.tsx` の既存 `filterDays` と新規 `satisficingFilter.ts` の役割分担（既存 `DayFilter` に `deadline` を足すか、満足化プリセット層として上に被せるか）を master のソースで確認する必要がある。
- **`/relocation/timing`・`/relocation/market` の既存「平年比」テーブルの色**：今回の新部品では緑・赤を使わない方針を徹底するが、既存画面の「平年比」列に `text-emerald-700` / `text-rose-700` が残っている箇所がある（例：`timing/page.tsx` 2311〜2313行）。新機能の実装時に混同されないよう、新部品のレビュー基準を明確にしておく。
