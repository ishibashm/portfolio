/**
 * 日本のお金の流れの保存済みスナップショット。
 *
 * 値は各出典の公表表から転記した実測値だけを置く。空配列はゼロではなく欠測。
 * 更新時は sourceUrl の原表と observedAt を照合し、推計・予算は実績に混ぜない。
 */
export type MoneyFlowGroup = "money" | "government" | "company" | "household";

export interface MoneyFlowPoint {
  readonly date: string;
  readonly value: number;
  readonly status?: "actual" | "preliminary";
}

export interface MoneyFlowSeries {
  readonly id: string;
  readonly label: string;
  readonly group: MoneyFlowGroup;
  readonly kind: "stock" | "flow" | "index" | "ratio";
  readonly unit: string;
  readonly frequency: string;
  readonly coverage: string;
  readonly observedAt: string;
  /** 原表を取得・照合した日（日本時間）。 */
  readonly retrievedAt: string;
  readonly source: string;
  readonly sourceUrl: string;
  readonly updateMethod: string;
  readonly note: string;
  readonly missing: string | null;
  /** 次の観測がまだ公表されていないときの注記（例：2025年度は未公表）。見込み値で埋めない。 */
  readonly unpublished?: string;
  readonly points: readonly MoneyFlowPoint[];
}

const BOJ_MONEY = "https://www.stat-search.boj.or.jp/ssi/mtshtml/md02_m_1.html";
const BOJ_FLOW = "https://www.stat-search.boj.or.jp/ssi/mtshtml/ff_q_1.html";
/** 理財局「最近20カ年間の年度末の国債残高の推移」普通国債・計（2007〜2025年度末実績）。 */
const MOF_BONDS = "https://www.mof.go.jp/jgbs/reference/appendix/zandaka01.pdf";
/** 財政関係基礎データ（令和8年4月）「一般会計公債発行額の推移」公債残高（1995〜2006年度末）。 */
const MOF_BONDS_LONG =
  "https://www.mof.go.jp/policy/budget/fiscal_condition/basic_data/202604/sy202604f.pdf";
/** 財政関係基礎データ（令和8年4月）「一般会計税収の予算額と決算額の推移」決算額（〜2024年度）。 */
const MOF_TAX =
  "https://www.mof.go.jp/policy/budget/fiscal_condition/basic_data/202604/sy202604c.pdf";
/** 令和7年度一般会計決算概要（予算決算比較表）。2025年度の税収決算額。 */
const MOF_TAX_FY2025 =
  "https://www.mof.go.jp/policy/budget/budger_workflow/account/fy2025/yosankessanhikakuhyour7.pdf";
const MOF_CORP_CALC =
  "https://www.mof.go.jp/pri/reference/ssc/results/calculation.htm";
const MOF_CORP_NON_FINANCIAL = "https://www.e-stat.go.jp/dbview?sid=0003060791";
const MOF_CORP_ALL = "https://www.e-stat.go.jp/dbview?sid=0003061945";
const BOJ_LOANS = "https://www.boj.or.jp/statistics/dl/loan/ldo/index.htm";
const GDP_NOMINAL =
  "https://www.esri.cao.go.jp/jp/sna/data/data_list/sokuhou/files/2026/qe263_2/tables/gaku-mfy2632.csv";
const GDP_REAL =
  "https://www.esri.cao.go.jp/jp/sna/data/data_list/sokuhou/files/2026/qe263_2/tables/gaku-jfy2632.csv";
const PB =
  "https://www.esri.cao.go.jp/jp/sna/data/data_list/kakuhou/files/2025/sankou/pdf/point_flow20261222.pdf";
const CPI =
  "https://www.e-stat.go.jp/stat-search/file-download?statInfId=000032103936&fileKind=1";
const FIES =
  "https://www.e-stat.go.jp/stat-search/file-download?statInfId=000040270658&fileKind=4";
const WAGE =
  "https://www.mhlw.go.jp/toukei/itiran/roudou/monthly/r07/25cr/dl/sankou25cr.pdf";

export const MONEY_FLOW_SNAPSHOT_DATE = "2026-12-24";

export const JAPAN_MONEY_FLOW: readonly MoneyFlowSeries[] = [
  {
    id: "m2",
    label: "M2",
    group: "money",
    kind: "stock",
    unit: "兆円（平残）",
    frequency: "年次抜粋（月次原表）",
    coverage: "2004-03〜2026-11（3月末月の平残＋最新月）",
    retrievedAt: MONEY_FLOW_SNAPSHOT_DATE,
    observedAt: "2026-11",
    source: "日本銀行・マネーストック統計",
    sourceUrl: BOJ_MONEY,
    updateMethod:
      "日銀CSVのMD02'MAM1NAM2M2MOから各年3月と最新月を抽出し、億円を兆円へ換算",
    note: "現行水準系列の収録開始は2003年4月。旧マネーサプライ水準とは接続せず、前年比系列とも混同しない。支出や所得のフローとは直接比較しない。",
    missing: null,
    points: [
      { date: "2004-03", value: 682.5916 },
      { date: "2005-03", value: 696.5119 },
      { date: "2006-03", value: 706.1195 },
      { date: "2007-03", value: 713.8415 },
      { date: "2008-03", value: 729.9474 },
      { date: "2009-03", value: 746.2845 },
      { date: "2010-03", value: 766.2193 },
      { date: "2011-03", value: 786.0811 },
      { date: "2012-03", value: 809.2707 },
      { date: "2013-03", value: 833.8735 },
      { date: "2014-03", value: 863.4439 },
      { date: "2015-03", value: 894.3131 },
      { date: "2016-03", value: 921.4352 },
      { date: "2017-03", value: 959.7629 },
      { date: "2018-03", value: 989.0903 },
      { date: "2019-03", value: 1012.505 },
      { date: "2020-03", value: 1044.2899 },
      { date: "2021-03", value: 1143.6375 },
      { date: "2022-03", value: 1183.3171 },
      { date: "2023-03", value: 1213.4406 },
      { date: "2024-03", value: 1244.3081 },
      { date: "2025-03", value: 1254.6086 },
      { date: "2026-03", value: 1279.5037 },
      { date: "2026-11", value: 1295.2985 },
    ],
  },
  {
    id: "cash-deposits",
    label: "家計の現金・預金",
    group: "money",
    kind: "stock",
    unit: "兆円",
    frequency: "四半期",
    coverage: "1997-12〜2026-09（各年12月＋最新四半期）",
    retrievedAt: MONEY_FLOW_SNAPSHOT_DATE,
    observedAt: "2026-09",
    source: "日本銀行・資金循環統計",
    sourceUrl: BOJ_FLOW,
    updateMethod:
      "日銀API（DB=FF、FOF_FFAS430A100）の各年4Qと最新四半期を取得し、億円を兆円へ換算",
    note: "家計部門全体の期末残高で、平均的な一世帯の保有額ではない。四半期原表から各年12月と最新のみ保存。",
    missing: null,
    points: [
      695.6391, 727.3279, 750.9923, 758.9638, 770.5674, 782.3591, 780.427,
      783.3854, 799.2704, 796.2431, 804.2599, 811.5536, 823.6297, 836.0219,
      855.3011, 873.2955, 894.5407, 911.084, 927.7086, 945.3439, 970.1354,
      985.6338, 1007.9018, 1057.2163, 1093.6084, 1116.7078, 1127.9203,
      1134.6349, 1139.9381,
    ]
      .map((value, index) => ({ date: `${1997 + index}-12`, value }))
      .concat([{ date: "2026-09", value: 1121.9084 }]),
  },
  {
    id: "private-loans",
    label: "民間企業向け貸出",
    group: "money",
    kind: "stock",
    unit: "兆円（期末残高）",
    frequency: "四半期",
    coverage: "1996〜2026年各3月末（国内銀行3勘定合算）",
    retrievedAt: MONEY_FLOW_SNAPSHOT_DATE,
    observedAt: "2026-03",
    source: "日本銀行・貸出先別貸出金（業種別）",
    sourceUrl: BOJ_LOANS,
    updateMethod:
      "日銀API（DB=LA01）のDLLILKG90_DLLI5DS2T、61...TRO、62...TPN、63...TFLから各年1Qを取得し、総貸出から後3者を控除して億円を兆円へ換算",
    note: "国内銀行の銀行・信託・海外店勘定合算。中央政府とオフショア勘定は原表の対象外。企業には金融業と個人企業を含む。四半期原表から毎年3月末だけを保存。",
    missing: null,
    points: [
      407.714, 400.1186, 390.445, 376.6494, 375.173, 358.5069, 332.5744,
      307.1707, 289.4118, 272.72, 272.7587, 278.0651, 278.3292, 287.9026,
      279.2821, 273.1593, 272.1523, 276.2715, 281.549, 290.1074, 298.8772,
      308.926, 315.8157, 327.0237, 334.5451, 355.6696, 360.7976, 378.6272,
      399.2664, 413.7977, 446.2652,
    ].map((value, index) => ({ date: `${1996 + index}-03`, value })),
  },
  {
    id: "jgb",
    label: "普通国債残高",
    group: "government",
    kind: "stock",
    unit: "兆円（年度末・額面）",
    frequency: "年度",
    coverage: "1995〜2025年度末（実績）",
    retrievedAt: MONEY_FLOW_SNAPSHOT_DATE,
    observedAt: "2025年度末（2026年3月末）",
    source: "財務省・普通国債残高",
    sourceUrl: MOF_BONDS,
    updateMethod: `財務省の原表（億円）を兆円へ換算して保存。2007〜2025年度末は理財局「最近20カ年間の年度末の国債残高の推移」の普通国債・計、1995〜2006年度末は財政関係基礎データ「一般会計公債発行額の推移」の公債残高（${MOF_BONDS_LONG}）。2007〜2024年度は両表が全点一致。2026年度末の見込みは含めない`,
    note: "残高。各年度の3月末現在額（額面）で、2024年度以前は翌年度借換のための前倒債を含む。単年度の税収・PBはフローなので、前年差かGDP比で見る。",
    missing: null,
    points: [
      2_251_847, 2_446_581, 2_579_875, 2_952_491, 3_316_687, 3_675_547,
      3_924_341, 4_210_991, 4_569_736, 4_990_137, 5_269_279, 5_317_015,
      5_414_584, 5_459_356, 5_939_717, 6_363_117, 6_698_674, 7_050_072,
      7_438_676, 7_740_831, 8_054_182, 8_305_733, 8_531_789, 8_740_434,
      8_866_945, 9_466_468, 9_914_111, 10_270_973, 10_536_526, 10_797_344,
      11_042_984,
    ].map((oku, index) => ({
      date: String(1995 + index),
      value: oku / 10_000,
    })),
  },
  {
    id: "nominal-gdp",
    label: "名目GDP",
    group: "government",
    kind: "flow",
    unit: "兆円／年度",
    frequency: "年度",
    coverage: "1994〜2025年度（2020年基準）",
    retrievedAt: MONEY_FLOW_SNAPSHOT_DATE,
    observedAt: "2025年度",
    source: "内閣府・国民経済計算",
    sourceUrl: GDP_NOMINAL,
    updateMethod:
      "内閣府GDP速報CSV（名目年度・10億円）の第1列を兆円へ換算して保存",
    note: "物価変動を含む生産のフロー。最新公表で全期間が遡及改定され得る。残高系列のGDP比の分母に使う。",
    missing: null,
    points: [
      522.0403, 534.7062, 549.359, 552.2607, 540.9567, 536.8624, 545.8445,
      535.3987, 530.5473, 532.4111, 534.6032, 538.8724, 542.8157, 543.816,
      522.4717, 500.842, 509.1794, 504.2047, 504.5383, 519.1542, 533.7461,
      551.9449, 556.2733, 567.6681, 569.9444, 570.6189, 554.6339, 576.2033,
      591.5411, 622.3349, 649.3197, 679.4595,
    ].map((value, index) => ({ date: String(1994 + index), value })),
  },
  {
    id: "real-gdp",
    label: "実質GDP",
    group: "government",
    kind: "flow",
    unit: "兆円（2020年連鎖価格）／年度",
    frequency: "年度",
    coverage: "1994〜2025年度（2020年連鎖価格）",
    retrievedAt: MONEY_FLOW_SNAPSHOT_DATE,
    observedAt: "2025年度",
    source: "内閣府・国民経済計算",
    sourceUrl: GDP_REAL,
    updateMethod:
      "内閣府GDP速報CSV（実質年度・10億円）の第1列を兆円へ換算して保存",
    note: "物価変動を除いた連鎖価格の生産フロー。基準改定で遡及改定され得る。名目額や税収との割算には使わない。",
    missing: null,
    points: [
      465.1766, 479.1933, 493.5485, 493.7914, 486.7112, 489.9478, 503.7199,
      499.5525, 503.7951, 513.1863, 521.1911, 532.9601, 541.1751, 547.4657,
      529.2719, 512.9609, 530.5037, 533.1301, 537.2345, 552.5412, 554.3993,
      564.3727, 567.875, 578.1525, 581.4435, 575.9414, 554.5512, 575.7526,
      584.2787, 586.3433, 592.3732, 599.7398,
    ].map((value, index) => ({ date: String(1994 + index), value })),
  },
  {
    id: "tax",
    label: "一般会計税収",
    group: "government",
    kind: "flow",
    unit: "兆円／年度",
    frequency: "年度",
    coverage: "1995〜2025年度（決算）",
    retrievedAt: MONEY_FLOW_SNAPSHOT_DATE,
    observedAt: "2025年度",
    source: "財務省・一般会計税収の予算額と決算額の推移",
    sourceUrl: MOF_TAX,
    updateMethod: `財務省の原表の決算額（億円）を兆円へ換算して保存。1995〜2024年度は財政関係基礎データ「一般会計税収の予算額と決算額の推移」、2025年度は令和7年度決算の予算決算比較表（${MOF_TAX_FY2025}、億円未満切捨）。予算額・補正後予算は含めない`,
    note: "単年度フロー。決算額で、予算額・補正後予算とは区別する。",
    missing: null,
    points: [
      519_308, 520_601, 539_415, 494_319, 472_345, 507_125, 479_481, 438_332,
      432_824, 455_890, 490_654, 490_691, 510_182, 442_673, 387_331, 414_868,
      428_326, 439_314, 469_529, 539_707, 562_854, 554_686, 587_875, 603_564,
      584_415, 608_216, 670_379, 711_374, 720_761, 752_321, 842_226,
    ].map((oku, index) => ({
      date: String(1995 + index),
      value: oku / 10_000,
    })),
  },
  {
    id: "pb",
    label: "プライマリーバランス",
    group: "government",
    kind: "ratio",
    unit: "名目GDP比 %",
    frequency: "年度",
    coverage: "2005〜2025年度（各年度4月〜翌3月、国民経済計算）",
    retrievedAt: MONEY_FLOW_SNAPSHOT_DATE,
    observedAt: "2025年度（2025年4月〜2026年3月）",
    source: "内閣府・国民経済計算",
    sourceUrl: PB,
    updateMethod:
      "2025年度国民経済計算年次推計（フロー編）13ページの一般政府PB・対名目GDP比を保存",
    note: "純貸出/純借入から利子（FISIM調整前）の受払による増減を控除するSNA上の一般政府PB。政策上の国・地方PBとは範囲が異なり、マイナスは赤字。2025年度は実額-1.0兆円、名目GDP比-0.1%。",
    missing: null,
    points: [
      -3.3, -2.4, -2.2, -4.5, -9.0, -7.8, -7.7, -7.0, -6.2, -4.0, -2.5, -2.4,
      -2.0, -1.6, -2.4, -9.4, -5.6, -3.0, -1.7, -1.3, -0.1,
    ].map((value, index) => ({ date: String(2005 + index), value })),
  },
  {
    id: "ordinary-profit",
    label: "経常利益",
    group: "company",
    kind: "flow",
    unit: "兆円／年度",
    frequency: "年度",
    coverage: "1995〜2025年度（保存分）",
    retrievedAt: MONEY_FLOW_SNAPSHOT_DATE,
    observedAt: "2025年度",
    source: "財務省・法人企業統計（金融・保険を除く全産業・全規模）",
    sourceUrl: MOF_CORP_NON_FINANCIAL,
    updateMethod: "e-Stat時系列表の百万円を兆円へ換算して保存",
    note: "年度フロー。標本替えや業種範囲の変更があるため単純比較に注意。",
    missing: null,
    points: [
      26.269255, 27.78775, 27.805782, 21.164221, 26.9233, 35.866004, 28.246944,
      31.004911, 36.198866, 44.703461, 51.692635, 54.378587, 53.48928,
      35.462299, 32.118775, 43.727541, 45.274767, 48.461078, 59.638105,
      64.586091, 68.220084, 74.987218, 83.554295, 83.917665, 71.438502,
      62.853778, 83.924653, 95.279976, 106.769423, 114.728819, 124.831342,
    ].map((value, index) => ({ date: String(1995 + index), value })),
  },
  {
    id: "personnel-cost",
    label: "人件費",
    group: "company",
    kind: "flow",
    unit: "兆円／年度",
    frequency: "年度",
    coverage: "2007〜2025年度（保存分）",
    retrievedAt: MONEY_FLOW_SNAPSHOT_DATE,
    observedAt: "2025年度",
    source: "財務省・法人企業統計（金融・保険を除く全産業・全規模）",
    sourceUrl: MOF_CORP_NON_FINANCIAL,
    updateMethod:
      "役員給与・役員賞与・従業員給与・従業員賞与・福利厚生費を合計し、百万円を兆円へ換算",
    note: "退職給与引当金等を含む福利厚生費を含む。年度フロー。",
    missing: null,
    points: [
      198.147337, 197.501739, 196.708511, 194.838808, 199.900263, 196.89874,
      192.034767, 195.896461, 198.222785, 201.879118, 206.480526, 208.608835,
      202.274321, 195.407196, 206.595327, 214.444666, 221.663381, 229.351541,
      235.286862,
    ].map((value, index) => ({ date: String(2007 + index), value })),
  },
  {
    id: "retained-earnings",
    label: "利益剰余金",
    group: "company",
    kind: "stock",
    unit: "兆円（年度末）",
    frequency: "年度",
    coverage: "2008〜2025年度（保存分）",
    retrievedAt: MONEY_FLOW_SNAPSHOT_DATE,
    observedAt: "2025年度末",
    source: "財務省・法人企業統計（金融・保険を含む全産業・全規模）",
    sourceUrl: MOF_CORP_ALL,
    updateMethod: "e-Stat時系列表の年度末残高（百万円）を兆円へ換算して保存",
    note: "累積利益の残高で、当年度の利益フローではない。他の企業3系列とは金融・保険の範囲が異なる。",
    missing: null,
    points: [
      309.210295, 300.749293, 325.689974, 315.554969, 342.012596, 372.626366,
      403.19971, 429.215689, 460.612237, 507.445415, 526.016642, 538.577244,
      550.719213, 585.053507, 627.52724, 678.746885, 717.612933, 738.91805,
    ].map((value, index) => ({ date: String(2008 + index), value })),
  },
  {
    id: "labor-share",
    label: "労働分配率",
    group: "company",
    kind: "ratio",
    unit: "%",
    frequency: "年度",
    coverage: "2007〜2025年度（保存分）",
    retrievedAt: MONEY_FLOW_SNAPSHOT_DATE,
    observedAt: "2025年度",
    source: "財務省・法人企業統計（金融・保険を除く全産業・全規模）",
    sourceUrl: MOF_CORP_CALC,
    updateMethod: "人件費 ÷ 付加価値額 × 100（各年度の公表実額から再計算）",
    note: "人件費＝役員・従業員の給与賞与＋福利厚生費。付加価値＝人件費＋支払利息等＋賃借料＋租税公課＋営業純益。",
    missing: null,
    points: [
      69.414, 74.718, 74.695, 71.654, 72.656, 72.299, 69.5, 68.793, 67.496,
      67.564, 66.241, 66.334, 68.644, 71.492, 68.865, 67.454, 65.146, 64.224,
      62.966,
    ].map((value, index) => ({ date: String(2007 + index), value })),
  },
  {
    id: "real-wage",
    label: "実質賃金",
    group: "household",
    kind: "ratio",
    unit: "前年比 %",
    frequency: "年",
    coverage: "1991〜2025年（調査産業計・5人以上）",
    retrievedAt: MONEY_FLOW_SNAPSHOT_DATE,
    observedAt: "2025年",
    source: "厚生労働省・毎月勤労統計／労働経済白書",
    sourceUrl: WAGE,
    updateMethod:
      "毎月勤労統計の年平均・実質賃金指数（現金給与総額）の公表前年比を保存",
    note: "名目賃金を持家の帰属家賃を除くCPIで実質化。水準額ではない。2004〜2011年は時系列比較用推計値、2024年前年比は2023年参考値との比較。",
    missing: null,
    points: [
      1.1, 0.4, -0.9, 0.9, 1.4, 1.1, 0.0, -1.9, -1.1, 0.9, -0.6, -1.9, -0.5,
      -0.5, 1.2, -0.1, -1.1, -1.9, -2.3, 1.4, -0.1, -0.8, -0.7, -2.8, -0.8, 0.8,
      -0.2, 0.2, -1.0, -1.2, 0.6, -1.0, -2.5, -0.3, -1.3,
    ].map((value, index) => ({ date: String(1991 + index), value })),
  },
  {
    id: "cpi",
    label: "消費者物価指数",
    group: "household",
    kind: "index",
    unit: "2020年=100",
    frequency: "年",
    coverage: "1995〜2025年（全国・総合、2020年基準）",
    retrievedAt: MONEY_FLOW_SNAPSHOT_DATE,
    observedAt: "2025年",
    source: "総務省統計局・消費者物価指数（長期時系列）",
    sourceUrl: CPI,
    updateMethod:
      "e-Stat『2020年基準 長期時系列データ 品目別価格指数 全国 年平均』CSVの総合（類・品目符号0001）を保存",
    note: "平均的な価格変化で、個々の世帯の生活費とは一致しない。過去分も2020年基準へ接続済みの公表値。2026年以降の2025年基準とは混ぜない。",
    missing: null,
    points: [
      95.9, 96.0, 97.7, 98.3, 98.0, 97.3, 96.7, 95.8, 95.5, 95.5, 95.2, 95.5,
      95.5, 96.8, 95.5, 94.8, 94.5, 94.5, 94.9, 97.5, 98.2, 98.1, 98.6, 99.5,
      100.0, 100.0, 99.8, 102.3, 105.6, 108.5, 111.9,
    ].map((value, i) => ({ date: String(1995 + i), value })),
  },
  {
    id: "disposable-income",
    label: "可処分所得",
    group: "household",
    kind: "flow",
    unit: "円／月・世帯",
    frequency: "年",
    coverage: "2000〜2025年平均（二人以上の世帯のうち勤労者世帯）",
    retrievedAt: MONEY_FLOW_SNAPSHOT_DATE,
    observedAt: "2025年",
    source: "総務省統計局・家計調査（家計収支編・長期時系列）",
    sourceUrl: FIES,
    updateMethod:
      "e-Stat長期時系列『用途分類：収入及び支出金額（年）二人以上の世帯のうち勤労者世帯』の可処分所得（1世帯当たり1か月間・名目）を保存",
    note: "名目の月額平均。世帯人員・有業人員の減少や2018年の家計簿改正の影響を含み、同じ世帯の所得推移ではない。単身世帯は含まない。",
    missing: null,
    points: [
      474411, 466003, 453716, 440667, 446288, 441156, 441448, 442504, 442749,
      427912, 429967, 420538, 425005, 426132, 423541, 427270, 428697, 434415,
      455125, 476645, 498639, 492681, 500914, 494668, 522569, 532408,
    ].map((value, i) => ({ date: String(2000 + i), value })),
  },
  {
    id: "household-assets",
    label: "家計金融資産",
    group: "household",
    kind: "stock",
    unit: "兆円",
    frequency: "四半期",
    coverage: "1997-12〜2026-09（各年12月＋最新四半期）",
    retrievedAt: MONEY_FLOW_SNAPSHOT_DATE,
    observedAt: "2026-09",
    source: "日本銀行・資金循環統計",
    sourceUrl: BOJ_FLOW,
    updateMethod:
      "日銀API（DB=FF、FOF_FFAS430A900）の各年4Qと最新四半期を取得し、億円を兆円へ換算",
    note: "家計部門の期末集計残高。分布が大きいため一人当たり額とは読まない。四半期原表から各年12月と最新のみ保存。",
    missing: null,
    points: [
      1285.1274, 1314.9797, 1401.6299, 1408.8682, 1387.6456, 1419.3201,
      1457.8928, 1469.7166, 1627.0805, 1640.7165, 1596.9994, 1516.2197,
      1546.4629, 1563.9107, 1566.7685, 1622.3929, 1708.1298, 1759.0546,
      1786.7447, 1798.0835, 1871.5653, 1848.72, 1902.3808, 1949.1223, 2063.2231,
      2066.7095, 2171.9727, 2246.8724, 2391.6628,
    ]
      .map((value, index) => ({ date: `${1997 + index}-12`, value }))
      .concat([{ date: "2026-09", value: 2522.1927 }]),
  },
] as const;

export function moneyFlowSeries(id: string): MoneyFlowSeries | undefined {
  return JAPAN_MONEY_FLOW.find((series) => series.id === id);
}
