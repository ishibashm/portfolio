import { METHODOLOGY_BASE } from "@/lib/bunseki/methodologyConfig";
import type {
  ChangelogRow,
  DataSourceRow,
  EntranceIndicatorCard,
  Formula,
  IndicatorDoc,
  IndicatorId,
  ReferenceItem,
} from "@/lib/bunseki/methodologyTypes";

export const INDICATOR_IDS: readonly IndicatorId[] = [
  "cp-anx-w",
  "cp-anx-m",
] as const;

export const COMMON_FORMULAS: ReadonlyArray<Formula> = [
  {
    id: "common-pr",
    title: "百分位順位（パーセンタイル順位 PR）",
    latex: String.raw`\mathrm{PR}(x;\; W) = 100 \times \frac{\#\{u \in W \mid u < x\} + 0.5 \times \#\{u \in W \mid u = x\}}{N}`,
    plainExplanation:
      "比較する過去の窓 W（長さ N、対象時点の値 x 自身を含む）の中で、x が下から何パーセントの位置にあるかを中位順位法（同値に 0.5 を配分する方式）で表します。自分自身を含むため値域は [50/N, 100 - 50/N] となり、符号を反転しても PR(-x; -W) = 100 - PR(x; W) が厳密に成り立ちます。",
    symbols: [
      { symbol: "x", label: "対象時点の値" },
      { symbol: "W", label: "対象時点を含む長さ N の比較窓の集合" },
      { symbol: "N", label: "窓の長さ（週次 156、月次 60）" },
      { symbol: "#{...}", label: "条件を満たす要素の個数" },
    ],
  },
  {
    id: "common-median",
    title: "中央値（メディアン）",
    latex: String.raw`\mathrm{median}(x_1, \dots, x_N) = \begin{cases} x_{((N+1)/2)} & (N \text{ が奇数}) \\[6pt] \dfrac{x_{(N/2)} + x_{(N/2 + 1)}}{2} & (N \text{ が偶数}) \end{cases}`,
    plainExplanation:
      "データを小さい順に並べたときのちょうど真ん中の値です。データ件数 N が偶数のときは中央の 2 値の平均をとります。極端な外れ値の影響を受けにくい基準値として用います。",
    symbols: [
      { symbol: "x_{(k)}", label: "小さい順に並べたときの k 番目の値" },
      { symbol: "N", label: "データの件数" },
    ],
  },
];

export const COMMON_RULES = {
  frequencySeparation:
    "週次・月次・日次のデータは 1 つの指標に混ぜません。週次は週次（CP-ANX-W）、月次は月次（CP-ANX-M）、日次は日次（CP-SPI）として別枠で算出します。",
  equalWeight:
    "後付けの当てはめ（過去データへの過度な適合）と標本外での減衰を避けるため、合成指標はすべて事前に固定した等重み（各系列 1/3 など）で計算します。",
  rounding:
    "内部計算は IEEE 754 倍精度浮動小数点数（64 ビット）で行い、途中段階や保存時には丸めません。画面表示時のみ小数第 1 位に四捨五入します（0.05 は切り上げ。非負値 x の表示値は floor(10x + 0.5) / 10）。再計算テストの許容誤差は 1e-9 以下とします。",
  missingAndRevision:
    "欠損や未公表の期間は 0 や前期値で埋めず「集計待ち（pending / NULL）」とします。公的統計の季節調整値改訂（景気ウォッチャー調査は毎年 2 月、消費動向調査は毎年 3 月）や CFTC の直近 4 週訂正があった場合は再計算し、確定済み月次レポートは黙って書き換えずに改訂後の値を別列で併記します。",
  versioning:
    "全指標の現行版は v1.0 です。入力系列の追加などは minor（v1.1）、計算式や窓の抜本的変更は major（v2.0）へ版を上げます。版を上げた直後から最低 3 か月間は旧版と新版の数値を併記し、旧版の固定 URL は削除せず残します。",
} as const;

export const ENTRANCE_CARDS: ReadonlyArray<EntranceIndicatorCard> = [
  {
    code: "CP-ANX-W",
    name: "週の不安のものさし",
    frequency: "週次",
    oneLine:
      "CFTC TFF の 3 契約（VIX 先物・E-mini S&P 500 先物・日本円先物）それぞれの建玉偏り CP-COT を等重みで単純平均した、0〜100 の週次代用指標です。",
    href: `${METHODOLOGY_BASE}/cp-anx-w`,
    version: "v1.0",
  },
  {
    code: "CP-ANX-M",
    name: "月の不安のものさし",
    frequency: "月次",
    oneLine:
      "内閣府の月次景況・消費統計 3 系列（景気ウォッチャー現状判断 DI・同先行き判断 DI・消費者態度指数）の過去 60 か月反転百分位順位を等重みで平均した、0〜100 の月次指標です。",
    href: `${METHODOLOGY_BASE}/cp-anx-m`,
    version: "v1.0",
  },
  {
    code: "CP-COT",
    name: "先物建玉の偏り個別指標",
    frequency: "週次",
    oneLine:
      "米 CFTC 金融先物建玉明細（TFF）におけるレバレッジ系ファンドの純建玉比率が、過去 156 週の中央値からどれだけ離れているかを契約ごとに 0〜100 の百分位順位で表す週次指標です。",
    href: null,
    version: "v1.0",
  },
  {
    code: "CP-SPI",
    name: "一宮・名勝 関心指数",
    frequency: "日次",
    oneLine:
      "諸国一宮・特別名勝・名勝のうち日本語版 Wikipedia 記事が対応づく集合 S の日次閲覧数を対数トリム平均でまとめ、直近 365 日の同じ日区分の中央値を基準 100 として指数化した日次指標です。",
    href: null,
    version: "v1.0",
  },
  {
    code: "CP-CAL-DIFF",
    name: "暦区分 関心差スコア",
    frequency: "日次（月次集計）",
    oneLine:
      "CP-SPI の対数水準から月（季節）の影響を除いた残差について、ある暦区分に属する日と属さない日の差を効果量 Hedges' g・巡回シフト置換検定・95% 信頼区間・BH 補正 q 値で併記する指標です。",
    href: null,
    version: "v1.0",
  },
];

export const COMMON_ACADEMIC_REFERENCES: ReadonlyArray<ReferenceItem> = [
  {
    text: "Harvey, C. R., Liu, Y., & Zhu, H. (2016). … and the Cross-Section of Expected Returns. The Review of Financial Studies, 29(1), 5–68.",
  },
  {
    text: "McLean, R. D., & Pontiff, J. (2016). Does Academic Research Destroy Stock Return Predictability? The Journal of Finance, 71(1), 5–32.",
    url: "https://doi.org/10.1111/jofi.12365",
  },
  {
    text: "Sullivan, R., Timmermann, A., & White, H. (2001). Dangers of Data Mining: The Case of Calendar Effects in Stock Returns. Journal of Econometrics, 105(1), 249–286.",
    url: "https://doi.org/10.1016/s0304-4076(01)00077-x",
  },
];

const CFTC_DATA_ROWS: ReadonlyArray<DataSourceRow> = [
  {
    name: "米国商品先物取引委員会（CFTC）建玉明細 TFF（Futures Only）",
    url: "https://publicreporting.cftc.gov/resource/gpe5-46if.json",
    license: "public domain（出典を明記し、CFTC の印章・ロゴは使わない）",
    frequency: "週次（火曜時点）",
    releaseSchedule:
      "毎週金曜 15:30（米東部時間）。2026-11-29 時点で入手できた最新基準日は 2026-11-17（火曜）",
    note: "対象 3 契約: 1170E1（VIX FUTURES / CBOE FUTURES EXCHANGE）、13874A（E-MINI S&P 500 / CME）、097741（JAPANESE YEN / CME）。スプレッド建玉は含めない。",
  },
];

const CAO_DATA_ROWS: ReadonlyArray<DataSourceRow> = [
  {
    name: "内閣府「景気ウォッチャー調査」現状判断 DI・先行き判断 DI（方向性・合計・季節調整値）",
    url: "https://www5.cao.go.jp/keizai3/watcher/watcher3.xlsx",
    license: "公共データ利用規約（第 1.0 版 / PDL1.0、出典と加工の旨を記載）",
    frequency: "月次（2000 年 1 月〜）",
    releaseSchedule:
      "調査は毎月 25 日〜月末、公表は翌月 8〜12 日ごろ 14:00 JST（2026 年 10 月調査: 2026-11-10、11 月調査: 2026-12-08、12 月調査: 2027-01-12）",
    note: "シート「1.景気の現状判断（方向性）」「2.景気の先行き判断（方向性）」の列 E（合計）。全国 2,050 人対象。",
  },
  {
    name: "内閣府 経済社会総合研究所「消費動向調査」消費者態度指数（二人以上の世帯・季節調整値）",
    url: "https://www.e-stat.go.jp/stat-search/files?tstat=000001014549",
    license:
      "公共データ利用規約（第 1.0 版 / PDL1.0。e-Stat API 経由時は API 規約第 7 条の指定クレジットを表示）",
    frequency: "月次（1982 年〜）",
    releaseSchedule:
      "調査月の月末ごろ公表（2026 年 10 月分は 2026-10-29 公表と公式ページに記載）",
    note: "「暮らし向き」「収入の増え方」「雇用環境」「耐久消費財の購入に関する判断」の 4 項目（5 段階評価に 1, 0.75, 0.5, 0.25, 0 の点を与え構成比で加重）の単純平均。e-Stat の statsDataId は実装時に確認。",
  },
];

export const ENTRANCE_DATA_SOURCES: ReadonlyArray<DataSourceRow> = [
  ...CFTC_DATA_ROWS,
  ...CAO_DATA_ROWS,
];

export const GLOBAL_CHANGELOG: ReadonlyArray<ChangelogRow> = [
  {
    version: "v1.0",
    effectiveDate: "2026-11-29",
    category: "新規公開",
    summary:
      "CP-ANX-W（CFTC 3 契約、156 週窓、等重み）および CP-ANX-M（内閣府 3 系列、60 か月窓、等重み）の初期定義を公開",
    reason:
      "公開データのみで誰でも検算可能な指標定義をブラックボックスにせず固定するため",
    diffFromPrevious: "—",
    permalink: `${METHODOLOGY_BASE}/cp-anx-w/v1.0`,
  },
];

const CP_ANX_W_DOC: IndicatorDoc = {
  id: "cp-anx-w",
  code: "CP-ANX-W",
  name: "週の不安のものさし",
  frequency: "週次",
  abstract: [
    "CP-ANX-W（週の不安のものさし）は、米国商品先物取引委員会（CFTC）の金融先物建玉明細（TFF, Futures Only）に含まれる 3 契約（VIX 先物・E-mini S&P 500 先物・日本円先物）について、レバレッジ系ファンドの建玉偏り（CP-COT）を等重みで単純平均した 0〜100 の週次代用指標です。",
    "日次・月次データの入力は禁止し、週次の公開データのみから算出します。現行版は v1.0（公開日 2026-11-29）です。",
    "これは VIX（恐怖指数）そのものではありません。公開データから作った別の指標であり、将来の相場予想や売買の判断には使えません。",
  ],
  background: [
    "本物の VIX（恐怖指数）や日経平均 VI 等は無償での再配信・商用サイト掲載の許諾がないため、利用規約上で保存・加工・表示が明確に許可されている公開データ（CFTC TFF、public domain）のみを用いて、週次の市場ポジションの偏りを測る代用指標として設計しました。",
    "複数契約を合成する重みについて、過去データに当てはめて最適化すると後付けの当てはめ（Sullivan, Timmermann & White 2001; Harvey, Liu & Zhu 2016）となり、将来の標本外では関係が弱まること（McLean & Pontiff 2016）が知られています。理論的に一意な重みも存在しないため、集計前に等重み（各契約 1/3）と決めて固定しています。",
    "比較窓の長さは、1 年（52 週）では一時的な局面の偏りに引きずられやすく、5 年以上では市場構造や建玉規模の長期変化が混ざりやすいため、約 3 年にあたる 156 週を事前に固定しました。",
  ],
  dataIntro: [
    "入力には、CFTC 建玉明細 TFF（Futures Only）の公開 API（Socrata）から取得する 3 契約のみを使います。使用する列は report_date_as_yyyy_mm_dd（火曜の基準日）、cftc_contract_market_code（契約コード）、open_interest_all（総建玉）、lev_money_positions_long（Leveraged Funds の買い建玉）、lev_money_positions_short（同売り建玉）です。スプレッド建玉（lev_money_positions_spread）は含めません。",
    "欠損・未公表の週や総建玉 OI = 0 の週、156 週分の有効値がそろわない週は前週値や 0 で埋めず、集計待ち（pending / NULL）とします。CFTC は過去報告を修正する場合があるため、取得のたびに直近 4 週を取り直して比較します。",
  ],
  data: CFTC_DATA_ROWS,
  method: {
    paragraphs: [
      "CP-ANX-W は、まず 3 契約それぞれの建玉偏り指標 CP-COT を算出し、それらを等重み 1/3 で単純平均して求めます。対数変換・差分・季節調整は行いません。",
      "各契約 m・基準日 w について、総建玉 OI > 0 を分母とした純建玉比率 r を求め、対象週 w を含む直近 156 週の窓における中央値からの絶対偏差 d を計算します。対象週の窓の中央値を使って窓内 156 週すべての偏差を作り直し、その中での百分位順位 p を CP-COT とします。",
      "内部計算は IEEE 754 倍精度浮動小数点数で行い、保存時には丸めません。表示時のみ小数第 1 位に四捨五入します（0.05 は切り上げ）。テスト許容誤差は 1e-9 です。",
    ],
    formulas: [
      {
        id: "cp-anx-w-net-ratio",
        title: "手順 1: 純建玉比率",
        latex: String.raw`r_{m,w} = \frac{L_{m,w} - S_{m,w}}{OI_{m,w}}`,
        plainExplanation:
          "契約 m・基準日 w の Leveraged Funds 買い建玉から売り建玉を引いた差を総建玉で割り、市場規模の違いをならした純建玉比率を求めます。",
        symbols: [
          { symbol: "r_{m,w}", label: "契約 m・基準日 w の純建玉比率" },
          {
            symbol: "L_{m,w}",
            label: "Leveraged Funds の買い建玉（lev_money_positions_long）",
          },
          {
            symbol: "S_{m,w}",
            label: "Leveraged Funds の売り建玉（lev_money_positions_short）",
          },
          { symbol: "OI_{m,w}", label: "総建玉（open_interest_all、OI > 0）" },
        ],
      },
      {
        id: "cp-anx-w-abs-dev",
        title: "手順 2: 156 週窓の中央値と絶対偏差",
        latex: String.raw`\tilde{r}_{m,w} = \mathrm{median}\bigl(\{r_{m,u} \mid u \in W_{m,w}\}\bigr), \qquad d^{(w)}_{m,u} = \left|r_{m,u} - \tilde{r}_{m,w}\right|`,
        plainExplanation:
          "対象週 w を含む直近 156 週の窓 W における純建玉比率の中央値を求め、窓内の各週 u について、その同じ中央値からの絶対偏差（プラス・マイナスの向きを問わない離れ具合）を計算します。",
        symbols: [
          {
            symbol: "W_{m,w}",
            label: "基準日 w を含む直近 156 週のローリング窓",
          },
          {
            symbol: "\\tilde{r}_{m,w}",
            label: "窓 W_{m,w} 内の純建玉比率の中央値",
          },
          {
            symbol: "d^{(w)}_{m,u}",
            label: "週 u の純建玉比率と窓中央値との絶対偏差",
          },
        ],
      },
      {
        id: "cp-anx-w-cp-cot",
        title: "手順 3: 契約別の百分位順位（CP-COT）",
        latex: String.raw`\text{CP-COT}_{m,w} = p_{m,w} = 100 \times \frac{\#\bigl\{u \in W_{m,w} \mid d^{(w)}_{m,u} < d^{(w)}_{m,w}\bigr\} + 0.5 \times \#\bigl\{u \in W_{m,w} \mid d^{(w)}_{m,u} = d^{(w)}_{m,w}\bigr\}}{156}`,
        plainExplanation:
          "窓内の 156 個の絶対偏差の中で、対象週 w の絶対偏差が下から何パーセントの位置にあるかを中位順位法（同値に 0.5 を配分）で 0〜100 の値にします。",
        symbols: [
          { symbol: "p_{m,w}", label: "契約 m・基準日 w の CP-COT（0〜100）" },
          { symbol: "d^{(w)}_{m,w}", label: "対象週 w の絶対偏差" },
        ],
      },
      {
        id: "cp-anx-w-score",
        title: "手順 4: 3 契約の等重み平均（CP-ANX-W）",
        latex: String.raw`\text{CP-ANX-W}_w = \frac{1}{3}\left(p_{\text{1170E1},w} + p_{\text{13874A},w} + p_{\text{097741},w}\right)`,
        plainExplanation:
          "3 契約（VIX 先物・E-mini S&P 500 先物・日本円先物）それぞれの百分位順位 p を等重み 1/3 で単純平均し、週の不安のものさしとします。3 契約すべてがそろった週のみ確定します。",
        symbols: [
          {
            symbol: "p_{\\text{1170E1},w}",
            label: "VIX 先物（1170E1）の CP-COT",
          },
          {
            symbol: "p_{\\text{13874A},w}",
            label: "E-mini S&P 500（13874A）の CP-COT",
          },
          {
            symbol: "p_{\\text{097741},w}",
            label: "日本円先物（097741）の CP-COT",
          },
        ],
      },
    ],
  },
  examples: [
    {
      title: "実データによる計算例（156 週窓）",
      referenceDate: "基準日 2026-11-17、窓 2023-11-28〜2026-11-17 の 156 週",
      intro: [
        "CFTC TFF の実データを用いて、基準日 2026-11-17 の 3 契約それぞれの CP-COT と、それらを平均した CP-ANX-W を検算した例です。",
      ],
      table: {
        caption:
          "基準日 2026-11-17（窓 2023-11-28〜2026-11-17）の 3 契約の検算結果",
        headers: [
          "契約（コード）",
          "買い L / 売り S / 総建玉 OI",
          "純建玉比率 r",
          "156 週中央値",
          "絶対偏差 d",
          "小さい件数 / 等しい件数",
          "p（表示値）",
        ],
        rows: [
          [
            "VIX 先物（1170E1）",
            "54,280 / 127,196 / 397,522",
            "-0.183426",
            "-0.069240",
            "0.114186",
            "149 / 1",
            "95.8333（95.8）",
          ],
          [
            "E-mini S&P 500（13874A）",
            "197,833 / 432,811 / 2,096,958",
            "-0.112057",
            "-0.163288",
            "0.051231",
            "127 / 1",
            "81.7308（81.7）",
          ],
          [
            "日本円先物（097741）",
            "93,108 / 116,898 / 390,361",
            "-0.060944",
            "-0.156682",
            "0.095738",
            "93 / 1",
            "59.9359（59.9）",
          ],
        ],
      },
      formulas: [
        {
          id: "cp-anx-w-ex-vix",
          title: "VIX 先物（1170E1）の百分位順位",
          latex: String.raw`p_{\text{1170E1}} = 100 \times \frac{149 + 0.5 \times 1}{156} = 95.8333 \;\longrightarrow\; \text{表示 } 95.8`,
          plainExplanation:
            "156 週の絶対偏差のうち、対象週より小さいものが 149 個、等しいものが自分自身の 1 個であるため、95.8333（表示 95.8）となります。",
          symbols: [
            { symbol: "149", label: "対象週の絶対偏差より小さい週の個数" },
            { symbol: "156", label: "窓の週数" },
          ],
        },
        {
          id: "cp-anx-w-ex-score",
          title: "3 契約の等重み平均（CP-ANX-W）",
          latex: String.raw`\text{CP-ANX-W}_{\text{2026-11-17}} = \frac{95.8333 + 81.7308 + 59.9359}{3} = 79.1667 \;\longrightarrow\; \text{表示 } 79.2`,
          plainExplanation:
            "3 契約の百分位順位を足して 3 で割ると 79.1667 となり、小数第 1 位へ四捨五入して 79.2 と表示します。",
          symbols: [
            { symbol: "79.1667", label: "3 契約の百分位順位の算術平均" },
            { symbol: "79.2", label: "小数第 1 位に四捨五入した表示値" },
          ],
        },
      ],
    },
    {
      title: "実データの直近 6 週の推移",
      referenceDate: "基準日（火曜）2026-10-13〜2026-11-17",
      intro: [
        "同じ 156 週窓の定義で算出した直近 6 週の CP-ANX-W 表示値の推移です。",
      ],
      table: {
        caption: "CP-ANX-W の直近 6 週の推移（表示値）",
        headers: [
          "基準日（火曜）",
          "2026-10-13",
          "2026-10-20",
          "2026-10-27",
          "2026-11-03",
          "2026-11-10",
          "2026-11-17",
        ],
        rows: [
          [
            "CP-ANX-W（表示値）",
            "67.8",
            "49.9",
            "47.5",
            "45.4",
            "42.6",
            "79.2",
          ],
        ],
      },
    },
  ],
  reading: [
    "値域は 0〜100 の範囲（厳密には 156 週窓のため [50/156, 100 - 50/156]）です。",
    "高い（100 に近い）: 3 つの先物契約において、レバレッジ系ファンドの建玉が過去 156 週の普段の中央値から大きく偏っている位置にあります。売り越し・買い越しのどちら側の偏りであっても高い値になります。",
    "低い（0 に近い）: 3 契約とも過去 156 週の中央値付近にあり、偏りが小さい位置にあります。",
    "値が高いことは「過去 156 週の建玉の偏りの位置」を示すだけであり、相場の将来や売買の方向とは無関係です。",
  ],
  limits: [
    "将来の予想ではない: 過去の公開データにおける位置を記録したものであり、今後の相場や出来事を予想するものではありません。",
    "売買の判断には使えない: 投資助言や取引のタイミングを示すものではなく、個別銘柄や金融商品の推奨を行いません。",
    "因果を示さない: 相関は因果ではありません。他の指標や暦と一緒に動いたとしても、原因と結果を示すものではありません。",
    "本物の VIX ではない: Cboe の VIX（恐怖指数）そのものではなく、公開データから作った別の代用指標です。",
    "占いの当たり外れを示さない: 伝統暦や九星気学の正しさ・良し悪しを裏づけるものではありません。",
    "データの構造上の制約: 火曜時点を金曜に公表するため時間遅れがあります。先物のみ（Futures Only）でありオプション・現物を含まず、絶対偏差のため極端な買い越しと極端な売り越しを区別しません。",
  ],
  references: {
    academic: COMMON_ACADEMIC_REFERENCES,
    dataSources: [
      {
        text: "CFTC 建玉明細 TFF 公開 API（Socrata）",
        url: "https://publicreporting.cftc.gov/resource/gpe5-46if.json",
      },
      {
        text: "CFTC Commitments of Traders 公式ページ",
        url: "https://www.cftc.gov/MarketReports/CommitmentsofTraders/index.htm",
      },
      {
        text: "CFTC Web Policy",
        url: "https://www.cftc.gov/WebPolicy/index.htm",
      },
    ],
  },
  latestVersion: "v1.0",
  versions: [
    {
      version: "1.0",
      publishedOn: "2026-11-29",
      changelog: [
        {
          version: "v1.0",
          effectiveDate: "2026-11-29",
          category: "新規公開",
          summary: "初期定義（CFTC 3 契約、156 週窓、等重み）を公開",
          reason: "公開データのみで検算可能な週次指標を固定するため",
          diffFromPrevious: "—",
          permalink: `${METHODOLOGY_BASE}/cp-anx-w/v1.0`,
        },
      ],
    },
  ],
  temporalCoverage: "2023-11-28/..",
  variableMeasured: [
    "VIX 先物（1170E1）建玉偏り百分位順位",
    "E-mini S&P 500（13874A）建玉偏り百分位順位",
    "日本円先物（097741）建玉偏り百分位順位",
    "CP-ANX-W（3 契約等重み平均）",
  ],
  measurementTechnique:
    "CFTC TFF（Futures Only）の 3 契約について Leveraged Funds の純建玉比率の 156 週中央値からの絶対偏差を百分位順位（中位順位法）へ変換し、等重み 1/3 で平均。",
};

const CP_ANX_M_DOC: IndicatorDoc = {
  id: "cp-anx-m",
  code: "CP-ANX-M",
  name: "月の不安のものさし",
  frequency: "月次",
  abstract: [
    "CP-ANX-M（月の不安のものさし）は、内閣府の月次景況・消費統計 3 系列（景気ウォッチャー調査 現状判断 DI・同 先行き判断 DI・消費動向調査 消費者態度指数）について、過去 60 か月の中で景況感が厳しい（低い）水準にあるほど高くなるよう反転した百分位順位を等重みで単純平均した 0〜100 の月次指標です。",
    "日次・週次データの入力は禁止し、月次の公的統計のみから算出します。現行版は v1.0（公開日 2026-11-29）です。",
    "これは VIX（恐怖指数）そのものではありません。公開データから作った別の指標であり、将来の景気・相場予想や売買の判断には使えません。",
  ],
  background: [
    "週次の市場建玉データとは更新頻度も対象も異なるため、街角の景況感や家計の暮らし向き意識を月次で測る別枠の指標として設計しました。頻度の異なるデータを 1 つの指標に混ぜない原則に従っています。",
    "3 系列を合成する重みは、後付け当てはめ（Sullivan, Timmermann & White 2001; Harvey, Liu & Zhu 2016）と標本外での減衰（McLean & Pontiff 2016）を避けるため、事前に等重み（各系列 1/3）で固定しています。",
    "比較窓の長さは、1〜2 年では月次標本数が少なく順位の刻みが粗くなり、10 年以上では過去の長期環境変化の影響が強まるため、5 年（60 か月）を事前に固定しました。",
  ],
  dataIntro: [
    "3 系列とも、内閣府が米国センサス局の X-12-ARIMA により算出した季節調整値をそのまま入力に用います（サイト独自の季節調整・対数変換・差分は行いません）。消費者態度指数は「暮らし向き」「収入の増え方」「雇用環境」「耐久消費財の購入に関する判断」の 4 項目の単純平均です。",
    "3 系列すべてが公表され、かつ各系列で過去 60 か月の有効値がそろった月だけ確定（confirmed）とします。1 系列でも未公表・欠損の間は前月値で埋めず集計待ち（pending / NULL）とします。景気ウォッチャー調査は毎年 2 月、消費動向調査は毎年 3 月に季節調整値が遡って改訂されるため、改訂時は全履歴を取り直して再計算します。",
  ],
  data: CAO_DATA_ROWS,
  method: {
    paragraphs: [
      "各系列 k（1: 現状判断 DI、2: 先行き判断 DI、3: 消費者態度指数）について、対象月 m を含む過去 60 か月窓における百分位順位 P を求め、元の値が低いほど高くなるように 100 から引いて反転値 q を算出します。",
      "3 系列の反転値 q を等重み 1/3 で単純平均した値を CP-ANX-M とします。内部計算は倍精度で行い、表示時のみ小数第 1 位に四捨五入します（0.05 は切り上げ）。テスト許容誤差は 1e-9 です。",
    ],
    formulas: [
      {
        id: "cp-anx-m-pr",
        title: "手順 1: 過去 60 か月窓での百分位順位",
        latex: String.raw`P_{k,m} = \mathrm{PR}(x_{k,m};\; X_{k,m}) = 100 \times \frac{\#\{u \in W_m \mid x_{k,u} < x_{k,m}\} + 0.5 \times \#\{u \in W_m \mid x_{k,u} = x_{k,m}\}}{60}`,
        plainExplanation:
          "系列 k の対象月 m の値が、直近 60 か月の窓の中で下から何パーセントの位置にあるかを中位順位法で求めます。",
        symbols: [
          { symbol: "x_{k,m}", label: "系列 k・対象月 m の季節調整値" },
          { symbol: "X_{k,m}", label: "対象月 m を含む直近 60 か月の値の集合" },
          { symbol: "W_m", label: "対象月 m を含む直近 60 か月の窓" },
          { symbol: "P_{k,m}", label: "系列 k・対象月 m の百分位順位" },
        ],
      },
      {
        id: "cp-anx-m-invert",
        title: "手順 2: 向きの反転",
        latex: String.raw`q_{k,m} = 100 - P_{k,m}`,
        plainExplanation:
          "元の 3 系列は値が低いほど景況感が厳しい向きであるため、100 から引くことで「厳しい水準ほど高い値」にそろえます。",
        symbols: [
          {
            symbol: "q_{k,m}",
            label: "向きを反転した系列 k の百分位順位（0〜100）",
          },
        ],
      },
      {
        id: "cp-anx-m-score",
        title: "手順 3: 3 系列の等重み平均（CP-ANX-M）",
        latex: String.raw`\text{CP-ANX-M}_m = \frac{1}{3}\left(q_{1,m} + q_{2,m} + q_{3,m}\right)`,
        plainExplanation:
          "現状判断 DI・先行き判断 DI・消費者態度指数の 3 つの反転百分位順位を等重み 1/3 で単純平均し、月の不安のものさしとします。",
        symbols: [
          {
            symbol: "q_{1,m}",
            label: "景気ウォッチャー 現状判断 DI の反転百分位順位",
          },
          {
            symbol: "q_{2,m}",
            label: "景気ウォッチャー 先行き判断 DI の反転百分位順位",
          },
          {
            symbol: "q_{3,m}",
            label: "消費動向調査 消費者態度指数の反転百分位順位",
          },
        ],
      },
    ],
  },
  examples: [
    {
      title: "実データによる 2 成分の計算例（60 か月窓）",
      referenceDate: "対象月 2026-10、60 か月窓 2021-11〜2026-10",
      intro: [
        "景気ウォッチャー調査の実データ（watcher3.xlsx）を用いて算出した、2026-10 および直近 4 か月の 2 成分（現状判断 DI・先行き判断 DI）の検算結果です。",
        "2026-10 の現状判断 DI（合計）は実数値 46.5 で 60 か月窓の位置 P_1 = 33.33、反転値 q_1 = 100 - 33.33 = 66.67 です。先行き判断 DI（合計）は実数値 46.4 で q_2 = 81.67 となります。",
      ],
      table: {
        caption: "景気ウォッチャー調査 2 成分の直近 4 か月実データ推移",
        headers: [
          "対象月",
          "現状判断 DI（実値）",
          "現状 q_1",
          "先行き判断 DI（実値）",
          "先行き q_2",
        ],
        rows: [
          ["2026-07", "45.8", "70.83", "45.5", "87.50"],
          ["2026-08", "46.2", "70.83", "47.4", "70.83"],
          ["2026-09", "46.4", "69.17", "47.1", "70.83"],
          ["2026-10", "46.5", "66.67", "46.4", "81.67"],
        ],
      },
    },
    {
      title: "3 成分合成の計算例",
      referenceDate: "対象月 2026-10（q_1・q_2 は実値、q_3 は仮値）",
      isPlaceholder: true,
      placeholderLabel: "仮値を使った手順の例（実データではありません）",
      intro: [
        "2026-11-29 時点で e-Stat のアプリ ID が無く消費者態度指数の 60 か月系列を取得していないため、3 成分そろった実数値は未算出です。",
        "現状・先行きは実値（q_1 = 66.67、q_2 = 81.67）を使い、消費者態度指数の q_3 に仮値（実データではありません）55.0 を置いた計算手順は次のとおりです。",
      ],
      formulas: [
        {
          id: "cp-anx-m-ex-placeholder",
          title: "仮値を用いた 3 成分合成の手順例",
          latex: String.raw`\text{CP-ANX-M}_{\text{仮値例}} = \frac{66.67 + 81.67 + 55.0}{3} = 67.78 \;\longrightarrow\; \text{表示 } 67.8`,
          plainExplanation:
            "実値の q_1 = 66.67、q_2 = 81.67 と仮値の q_3 = 55.0 を足して 3 で割ると 67.78（表示 67.8）になります。55.0 は仮値であり、67.78（表示 67.8）は実際の値ではありません。",
          symbols: [
            {
              symbol: "66.67",
              label: "2026-10 現状判断 DI の反転百分位順位（実値）",
            },
            {
              symbol: "81.67",
              label: "2026-10 先行き判断 DI の反転百分位順位（実値）",
            },
            {
              symbol: "55.0",
              label: "消費者態度指数の仮値（実データではない）",
            },
          ],
        },
      ],
      notes: [
        "55.0 は仮値であり、67.78（表示 67.8）は実際の値ではありません。",
      ],
    },
    {
      title: "教材用の手計算例（消費者態度指数 7 点・7 か月窓）",
      referenceDate:
        "2026 年 3〜9 月（実データ 7 点、窓を 7 か月に縮めた教材例）",
      intro: [
        "内閣府「結果の概要」PDF にある「二人以上の世帯・季節調整値」の実データ 7 点（2026 年 3〜9 月: 33.3, 32.2, 33.6, 33.8, 34.9, 35.5, 35.4）を用い、窓を 7 か月に縮めて最終点 35.4 の位置を手計算した例です。",
      ],
      formulas: [
        {
          id: "cp-anx-m-ex-7m",
          title: "7 か月窓での百分位順位と反転値（教材用）",
          latex: String.raw`P_{\text{教材7か月}} = 100 \times \frac{5 + 0.5 \times 1}{7} = 78.57, \qquad q_{\text{教材7か月}} = 100 - 78.57 = 21.43`,
          plainExplanation:
            "35.4 より小さい値が 5 個、等しい値が自分自身の 1 個なので P = 78.57 となり、100 から引いて q = 21.43 となります。本来の窓は 60 か月であり、この値は実際の CP-ANX-M には使いません。",
          symbols: [
            { symbol: "5", label: "35.4 より小さい値の個数" },
            {
              symbol: "7",
              label: "教材用に縮めた窓の長さ（本来の窓は 60 か月）",
            },
          ],
        },
      ],
    },
  ],
  reading: [
    "値域は 0〜100 の範囲（厳密には 60 か月窓のため [50/60, 100 - 50/60]）です。",
    "高い（100 に近い）: 過去 60 か月の中で、街角の景況感や消費者意識が厳しい（低い）側にある位置を示します。",
    "低い（0 に近い）: 過去 60 か月の中で、景況感や消費者意識が高い側にある位置を示します。",
    "値が高いことは「公開統計の過去 60 か月における位置」を示すだけであり、景気・市場の将来や投資判断とは無関係です。",
  ],
  limits: [
    "将来の予想ではない: 過去の公的統計における位置を記録したものであり、今後の景気・物価・相場を予想するものではありません。",
    "売買の判断には使えない: 投資助言や取引の判断材料ではなく、個別銘柄や金融商品に触れません。",
    "因果を示さない: 相関は因果ではありません。景況感の変化の原因を示すものではありません。",
    "本物の VIX ではない: Cboe の VIX（恐怖指数）そのものではなく、月次の公開統計から作った別の指標です。",
    "占いの当たり外れを示さない: 伝統暦や九星気学の正しさ・良し悪しを裏づけるものではありません。",
    "統計の性質上の制約: 月次統計のため日々の急変は捉えません。景気ウォッチャー調査は有意抽出調査のため標本誤差を計算できず、年 1 回の季節調整値改訂により過去の位置がわずかに変化します。消費者態度指数の e-Stat statsDataId は実装時に確認が必要です。",
  ],
  references: {
    academic: COMMON_ACADEMIC_REFERENCES,
    dataSources: [
      {
        text: "内閣府 景気ウォッチャー調査 統計表（Excel）",
        url: "https://www5.cao.go.jp/keizai3/watcher/watcher3.xlsx",
      },
      {
        text: "内閣府 景気ウォッチャー調査 公表予定一覧",
        url: "https://www5.cao.go.jp/keizai3/watcher/watcher-yotei.html",
      },
      {
        text: "内閣府「景気ウォッチャー調査の季節調整値改訂について」（2026-02-09）",
        url: "https://www5.cao.go.jp/keizai3/watcher/watcher_osirase20260209.pdf",
      },
      {
        text: "内閣府 ホームページの利用規約",
        url: "https://www.cao.go.jp/notice/rule.html",
      },
      {
        text: "内閣府 経済社会総合研究所 消費動向調査 作成方法",
        url: "https://www.esri.cao.go.jp/jp/stat/shouhi/shouhi_notice.html",
      },
      {
        text: "内閣府 経済社会総合研究所 消費動向調査 結果の概要（2026 年）",
        url: "https://www.esri.cao.go.jp/jp/stat/shouhi/kekkanogaiyou2026.pdf",
      },
      {
        text: "e-Stat 消費動向調査 統計表一覧",
        url: "https://www.e-stat.go.jp/stat-search/files?tstat=000001014549",
      },
      {
        text: "e-Stat 利用規約",
        url: "https://www.e-stat.go.jp/terms-of-use",
      },
      {
        text: "e-Stat API 利用規約",
        url: "https://www.e-stat.go.jp/api/agreement/",
      },
      {
        text: "e-Stat API クレジット表示案内",
        url: "https://www.e-stat.go.jp/api/api-info/credit",
      },
      {
        text: "デジタル庁 公共データ利用規約（第 1.0 版 / PDL1.0）",
        url: "https://www.digital.go.jp/resources/open_data/public_data_license_v1.0",
      },
    ],
  },
  latestVersion: "v1.0",
  versions: [
    {
      version: "1.0",
      publishedOn: "2026-11-29",
      changelog: [
        {
          version: "v1.0",
          effectiveDate: "2026-11-29",
          category: "新規公開",
          summary:
            "初期定義（内閣府 3 系列、60 か月窓、反転百分位順位、等重み）を公開",
          reason: "月次の公的統計のみで検算可能な指標を固定するため",
          diffFromPrevious: "—",
          permalink: `${METHODOLOGY_BASE}/cp-anx-m/v1.0`,
        },
      ],
    },
  ],
  temporalCoverage: "2021-11/..",
  variableMeasured: [
    "景気ウォッチャー調査 現状判断 DI（季節調整値）反転百分位順位",
    "景気ウォッチャー調査 先行き判断 DI（季節調整値）反転百分位順位",
    "消費動向調査 消費者態度指数（二人以上の世帯・季節調整値）反転百分位順位",
    "CP-ANX-M（3 系列等重み平均）",
  ],
  measurementTechnique:
    "内閣府の月次景況・消費統計 3 系列（X-12-ARIMA 季節調整値）について過去 60 か月窓の百分位順位を反転し、等重み 1/3 で平均。",
};

const INDICATORS: Record<IndicatorId, IndicatorDoc> = {
  "cp-anx-w": CP_ANX_W_DOC,
  "cp-anx-m": CP_ANX_M_DOC,
};

export function getIndicator(id: string): IndicatorDoc | null {
  const key = id as IndicatorId;
  return Object.prototype.hasOwnProperty.call(INDICATORS, key)
    ? INDICATORS[key]
    : null;
}

export function isKnownVersion(id: string, version: string): boolean {
  const doc = getIndicator(id);
  if (!doc) return false;
  return doc.versions.some((v) => `v${v.version}` === version);
}

export function getAllFormulas(): ReadonlyArray<Formula> {
  const list: Formula[] = [...COMMON_FORMULAS];
  for (const id of INDICATOR_IDS) {
    const doc = INDICATORS[id];
    list.push(...doc.method.formulas);
    for (const ex of doc.examples) {
      if (ex.formulas) {
        list.push(...ex.formulas);
      }
    }
  }
  return list;
}
