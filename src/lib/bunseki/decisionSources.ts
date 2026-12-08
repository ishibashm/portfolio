export interface MonthlyPoint {
  readonly date: string /* YYYY-MM-01 */;
  readonly value: number;
}

export interface AnnualPoint {
  readonly year: number;
  readonly value: number;
  readonly n: number;
}

export interface SourceInfo {
  readonly name: string;
  readonly url: string;
  readonly termsUrl: string;
  readonly termsLabel: string;
  readonly note: string;
}

export interface UnusedDecisionSource {
  readonly name: string;
  readonly provider: string;
  readonly reason: string;
  readonly url: string;
}

export const DECISION_FETCH_FAIL_REASON = "取得できませんでした";

/**
 * 自動取得の対象から外した公的・準公的データ一覧。
 * URL はいずれも公式ページの到達を確認済みのものを記載。
 */
export const UNUSED_DECISION_SOURCES: readonly UnusedDecisionSource[] = [
  {
    name: "フラット35の金利",
    provider: "住宅金融支援機構",
    reason:
      "利用規約における自動取得・二次利用の条件が確認できていないため自動取得しない。",
    url: "https://www.simulation.jhf.go.jp/flat35/kinri/index.php/rates/top",
  },
  {
    name: "貸出約定平均金利",
    provider: "日本銀行",
    reason:
      "再利用条件が確認できていないため自動取得しない（公式ページを参照）。",
    url: "https://www.boj.or.jp/statistics/dl/loan/yaku/index.htm",
  },
  {
    name: "有効求人倍率（一般職業紹介状況）",
    provider: "厚生労働省",
    reason:
      "e-Stat 経由での提供となっており、公表のたびにファイルURLが変わるため安定した直リンクが確認できていない。",
    url: "https://www.mhlw.go.jp/toukei/list/114-1.html",
  },
  {
    name: "毎月勤労統計調査",
    provider: "厚生労働省",
    reason:
      "e-Stat 経由での提供となっており、公表のたびにファイルURLが変わるため安定した直リンクが確認できていない。",
    url: "https://www.mhlw.go.jp/toukei/list/30-1.html",
  },
  {
    name: "法人企業統計調査",
    provider: "財務省",
    reason:
      "e-Stat 経由での提供となっており、公表のたびにファイルURLが変わるため安定した直リンクが確認できていない。",
    url: "https://www.mof.go.jp/pri/reference/ssc/index.htm",
  },
  {
    name: "不動産情報ライブラリAPI",
    provider: "国土交通省",
    reason: "利用にAPIキー（事前申請・発行）が必須のため使用しない。",
    url: "https://www.reinfolib.mlit.go.jp/help/apiManual/",
  },
  {
    name: "e-Stat API",
    provider: "総務省統計局・統計センター",
    reason: "利用にアプリケーションID（APIキー）が必要なため使用しない。",
    url: "https://www.e-stat.go.jp/api/",
  },
];

export function computeMean(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  let sum = 0;
  for (const v of values) sum += v;
  return sum / values.length;
}

export function computeMedian(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return sorted[mid];
  }
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * 標本分布内でのパーセンタイル位置（0〜100）。
 * (target未満の件数 + targetと同値の件数 × 0.5) / 全件数 × 100
 */
export function computePercentileRank(
  values: readonly number[],
  target: number,
): number | null {
  if (values.length === 0 || !Number.isFinite(target)) return null;
  let below = 0;
  let equal = 0;
  for (const v of values) {
    if (v < target) below += 1;
    else if (v === target) equal += 1;
  }
  return ((below + 0.5 * equal) / values.length) * 100;
}

export function previousYearMonth(isoMonth: string): string {
  const year = Number(isoMonth.slice(0, 4));
  return `${String(year - 1).padStart(4, "0")}${isoMonth.slice(4)}`;
}

export function previousCalendarMonth(isoMonth: string): string {
  const year = Number(isoMonth.slice(0, 4));
  const month = Number(isoMonth.slice(5, 7));
  if (month === 1) {
    return `${String(year - 1).padStart(4, "0")}-12-01`;
  }
  return `${String(year).padStart(4, "0")}-${String(month - 1).padStart(2, "0")}-01`;
}

export function computeYoySeries(
  points: readonly MonthlyPoint[],
): MonthlyPoint[] {
  const byDate = new Map<string, number>();
  for (const p of points) {
    byDate.set(p.date, p.value);
  }
  const out: MonthlyPoint[] = [];
  for (const p of points) {
    const prev = byDate.get(previousYearMonth(p.date));
    if (prev === undefined || prev === 0) continue;
    out.push({
      date: p.date,
      value: ((p.value - prev) / prev) * 100,
    });
  }
  return out;
}

export function computeMomSeries(
  points: readonly MonthlyPoint[],
): MonthlyPoint[] {
  const byDate = new Map<string, number>();
  for (const p of points) {
    byDate.set(p.date, p.value);
  }
  const out: MonthlyPoint[] = [];
  for (const p of points) {
    const prev = byDate.get(previousCalendarMonth(p.date));
    if (prev === undefined || prev === 0) continue;
    out.push({
      date: p.date,
      value: ((p.value - prev) / prev) * 100,
    });
  }
  return out;
}

export function jstYearOf(date: Date): number {
  return new Date(date.getTime() + 9 * 60 * 60 * 1000).getUTCFullYear();
}
