import { addDays, weekdayOf } from "../anomalyRules";
import type { DatePoint } from "../correlation";
import { quantileSorted } from "../hero/stats";
import type { SeriesFrequency } from "../timeline";

export type Tf = "d" | "w" | "m" | "y";

export const TF_ORDER: readonly Tf[] = ["d", "w", "m", "y"];

export const TF_LABEL: Readonly<Record<Tf, string>> = {
  d: "日足",
  w: "週足",
  m: "月足",
  y: "年足",
};

/**
 * 観測頻度に依らず暦ベースの「足」の本数で扱う（252 営業日は使わない）。
 */
export const TF_BARS_PER_YEAR: Readonly<Record<Tf, number>> = {
  d: 365,
  w: 52,
  m: 12,
  y: 1,
};

export const DEFAULT_FAN_HORIZON_BARS: Readonly<Record<Tf, number>> = {
  d: 45,
  w: 8,
  m: 6,
  y: 3,
};

export const MIN_BAR_FAN_SAMPLE: Readonly<Record<Tf, number>> = {
  d: 30,
  w: 30,
  m: 12,
  y: 12,
};

export interface Ohlc {
  /** 足の最終観測日（YYYY-MM-DD） */
  readonly date: string;
  readonly open: number;
  readonly high: number;
  readonly low: number;
  readonly close: number;
  /** 集計に含まれた観測点数 */
  readonly n: number;
}

export type MonthlyDrawAs = "monthly-points" | "monthly" | "yearly";

export interface MonthlyOnlyAggregateResult {
  readonly tf: Tf;
  readonly drawAs: MonthlyDrawAs;
  readonly points: readonly DatePoint[];
  readonly ohlc: readonly Ohlc[];
}

export type FrequencyDrawMode = "bars" | "weekly-points" | "monthly-points";

export interface BarFanInput {
  readonly closes: readonly DatePoint[];
  readonly kind: "pct" | "diff";
  readonly horizonBars?: number;
  readonly lookbackBars?: number;
  readonly tf: Tf;
  readonly todayJst: string;
}

export interface BarFanPoint {
  readonly date: string;
  readonly horizonBars: number;
  readonly p05: number;
  readonly p25: number;
  readonly p50: number;
  readonly p75: number;
  readonly p95: number;
}

export interface BarFan {
  readonly tf: Tf;
  readonly kind: "pct" | "diff";
  readonly anchorDate: string;
  readonly anchorValue: number;
  readonly n: number;
  readonly points: readonly BarFanPoint[];
}

/**
 * クエリ値から足種別を解釈する。無効・未指定は日足（"d"）。
 */
export function parseTf(v: string | readonly string[] | null | undefined): Tf {
  const raw = Array.isArray(v) ? v[0] : v;
  if (typeof raw !== "string") return "d";
  const trimmed = raw.trim();
  if (
    trimmed === "d" ||
    trimmed === "w" ||
    trimmed === "m" ||
    trimmed === "y"
  ) {
    return trimmed;
  }
  return "d";
}

/**
 * 足に対応する期間単位の語（日・週・か月・年）を返す。
 */
export function unitLabel(tf: Tf): string {
  switch (tf) {
    case "d":
      return "日";
    case "w":
      return "週";
    case "m":
      return "か月";
    case "y":
      return "年";
  }
}

/*
  ## 同じ系列を 1 回の表示で 30 回も並べ替えない（2026-12-14）

  日付で重複を潰して並べ替える処理。1 本 1,900 点で 0.31ms だが、
  /bunseki は取ってきた同じ系列をこの関数に**何十回も通す**
  （指標・扇形・変化点・逆張り・バックテストがそれぞれ呼ぶ）。
  暖まった状態の CPU プロファイルで、アプリ側の自前時間の 1 位だった。

  **鍵は配列そのもの**（WeakMap）。長さや両端で鍵を作ると、たまたま
  一致した別の系列に化ける余地が残る。配列の同一性なら取り違えは
  起きえないし、系列を捨てれば記憶も一緒に消える。

  **返すものは毎回作り直す。**今までこの関数は呼ばれるたびに新しい
  `{date, value}` を作っていたので、呼び出し側は返り値を書き換えても
  安全だった。覚えたものをそのまま配るとその前提が変わる。作り直す
  費用は 0.029ms で、並べ替え直す 0.313ms の 1/10。
*/
const cleanSortedCache = new WeakMap<readonly DatePoint[], DatePoint[]>();

export function cleanSortedPoints(points: readonly DatePoint[]): DatePoint[] {
  const cached = cleanSortedCache.get(points);
  if (cached) return cached.map((p) => ({ date: p.date, value: p.value }));

  const byDate = new Map<string, number>();
  for (const p of points) {
    if (!Number.isFinite(p.value)) continue;
    byDate.set(p.date, p.value);
  }
  const sorted = Array.from(byDate.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, value]) => ({ date, value }));
  cleanSortedCache.set(points, sorted);
  return sorted.map((p) => ({ date: p.date, value: p.value }));
}

function isoWeekMonday(iso: string): string {
  const wd = weekdayOf(iso);
  const daysSinceMonday = (wd + 6) % 7;
  return addDays(iso, -daysSinceMonday);
}

export function tfBucketKey(iso: string, tf: "w" | "m" | "y"): string {
  if (tf === "w") return isoWeekMonday(iso);
  if (tf === "m") return iso.slice(0, 7);
  return iso.slice(0, 4);
}

/**
 * 日次終値の系列を日足 OHLC に変換する（open=前日終値、high/low=max/min(open, close)）。
 * 実際の始値・高値・安値ではなく終値から作成する。
 */
export function toDailyOhlc(points: readonly DatePoint[]): Ohlc[] {
  const sorted = cleanSortedPoints(points);
  const out: Ohlc[] = [];
  for (let i = 0; i < sorted.length; i++) {
    const close = sorted[i].value;
    const open = i === 0 ? close : sorted[i - 1].value;
    out.push({
      date: sorted[i].date,
      open,
      high: Math.max(open, close),
      low: Math.min(open, close),
      close,
      n: 1,
    });
  }
  return out;
}

/**
 * 終値のみの観測列から指定足の OHLC を作成する。
 * 週は月曜始まり（ISO週）、月・年は暦。date は各足の最終観測日。
 * 実際の始値・高値・安値ではなく終値から作成する。
 */
export function aggregateOhlc(points: readonly DatePoint[], tf: Tf): Ohlc[] {
  if (tf === "d") {
    return toDailyOhlc(points);
  }
  const sorted = cleanSortedPoints(points);
  if (sorted.length === 0) return [];

  const out: Ohlc[] = [];
  let curKey = "";
  let curDate = "";
  let open = 0;
  let high = 0;
  let low = 0;
  let close = 0;
  let n = 0;

  for (const p of sorted) {
    const key = tfBucketKey(p.date, tf);
    if (n === 0) {
      curKey = key;
      curDate = p.date;
      open = p.value;
      high = p.value;
      low = p.value;
      close = p.value;
      n = 1;
    } else if (key === curKey) {
      curDate = p.date;
      if (p.value > high) high = p.value;
      if (p.value < low) low = p.value;
      close = p.value;
      n += 1;
    } else {
      out.push({ date: curDate, open, high, low, close, n });
      curKey = key;
      curDate = p.date;
      open = p.value;
      high = p.value;
      low = p.value;
      close = p.value;
      n = 1;
    }
  }
  if (n > 0) {
    out.push({ date: curDate, open, high, low, close, n });
  }
  return out;
}

/**
 * 指定足に集計した終値だけの DatePoint 列（各足の最終観測日）を返す。
 */
export function aggregateClose(
  points: readonly DatePoint[],
  tf: Tf,
): DatePoint[] {
  if (tf === "d") {
    return cleanSortedPoints(points);
  }
  return aggregateOhlc(points, tf).map((bar) => ({
    date: bar.date,
    value: bar.close,
  }));
}

/**
 * 指定足ごとに期間平均（算術平均）を算出した DatePoint 列（各足の最終観測日）を返す。
 * 気温などローソク足にしない日次系列の集計用。
 */
export function aggregateMean(
  points: readonly DatePoint[],
  tf: Tf,
): DatePoint[] {
  const sorted = cleanSortedPoints(points);
  if (tf === "d" || sorted.length === 0) {
    return sorted;
  }

  const out: DatePoint[] = [];
  let curKey = "";
  let curDate = "";
  let sum = 0;
  let n = 0;

  for (const p of sorted) {
    const key = tfBucketKey(p.date, tf);
    if (n === 0) {
      curKey = key;
      curDate = p.date;
      sum = p.value;
      n = 1;
    } else if (key === curKey) {
      curDate = p.date;
      sum += p.value;
      n += 1;
    } else {
      out.push({ date: curDate, value: sum / n });
      curKey = key;
      curDate = p.date;
      sum = p.value;
      n = 1;
    }
  }
  if (n > 0) {
    out.push({ date: curDate, value: sum / n });
  }
  return out;
}

/**
 * 月次系列向けの集計。
 * - d / w: 入力をそのまま返し、月の点として描く指定（drawAs: "monthly-points"）
 * - m: 入力をそのまま返す
 * - y: 年ごとの最終値に加え、年内の月次値から作った OHLC を返す
 */
export function monthlyOnlyAggregate(
  points: readonly DatePoint[],
  tf: Tf,
): MonthlyOnlyAggregateResult {
  const sorted = cleanSortedPoints(points);
  if (tf === "d" || tf === "w") {
    return {
      tf,
      drawAs: "monthly-points",
      points: sorted,
      ohlc: [],
    };
  }
  if (tf === "m") {
    return {
      tf,
      drawAs: "monthly",
      points: sorted,
      ohlc: aggregateOhlc(sorted, "m"),
    };
  }
  const yearlyOhlc = aggregateOhlc(sorted, "y");
  return {
    tf,
    drawAs: "yearly",
    points: yearlyOhlc.map((b) => ({ date: b.date, value: b.close })),
    ohlc: yearlyOhlc,
  };
}

/**
 * 系列の観測頻度ごとに足として集計できる足種別を返す。
 * - daily: d, w, m, y
 * - weekly: w, m, y（d では週の点として描画）
 * - monthly: m, y（d, w では月の点として描画）
 */
export function allowedTfForFrequency(freq: SeriesFrequency): readonly Tf[] {
  if (freq === "daily") return ["d", "w", "m", "y"];
  if (freq === "weekly") return ["w", "m", "y"];
  return ["m", "y"];
}

/**
 * 系列の観測頻度と選んだ足から、描画方式（足か点か）を返す。
 */
export function drawModeForFrequency(
  freq: SeriesFrequency,
  tf: Tf,
): FrequencyDrawMode {
  if (freq === "daily") return "bars";
  if (freq === "weekly") return tf === "d" ? "weekly-points" : "bars";
  return tf === "d" || tf === "w" ? "monthly-points" : "bars";
}

/**
 * 1 本あたりの目安日数（日=1, 週=7, 月=30, 年=365）。
 * 暦の正確な日付移動には addBars を使う。
 */
export function tfBarDays(tf: Tf): number {
  switch (tf) {
    case "d":
      return 1;
    case "w":
      return 7;
    case "m":
      return 30;
    case "y":
      return 365;
  }
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function formatYmd(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/**
 * 日付（YYYY-MM-DD）に足 k 本分（負なら過去側）を加えた暦日を返す。
 * 月・年で月末が移動先の月に存在しない場合はその月の末日に丸める。
 */
export function addBars(date: string, tf: Tf, k: number): string {
  const step = Math.trunc(k);
  if (step === 0) return date;
  if (tf === "d") return addDays(date, step);
  if (tf === "w") return addDays(date, step * 7);

  const y = Number(date.slice(0, 4));
  const m = Number(date.slice(5, 7));
  const d = Number(date.slice(8, 10));

  if (tf === "m") {
    const totalMonths = y * 12 + (m - 1) + step;
    const targetY = Math.floor(totalMonths / 12);
    const targetM = (((totalMonths % 12) + 12) % 12) + 1;
    const targetD = Math.min(d, daysInMonth(targetY, targetM));
    return formatYmd(targetY, targetM, targetD);
  }

  const targetY = y + step;
  const targetD = Math.min(d, daysInMonth(targetY, m));
  return formatYmd(targetY, m, targetD);
}

/**
 * 足の本数ベースの扇形。
 * 指定足に集計済みの終値系列から、過去（既定は最大5年、年足は全期間）の
 * 「h 本後の変化」の経験分布（h=1..horizonBars）を求め、5/25/50/75/95 分位を
 * 最後の足の終値に当てはめる。標本不足（日・週は n<30、月・年は n<12）なら null。
 */
export function barFan({
  closes,
  kind,
  horizonBars,
  lookbackBars,
  tf,
  todayJst,
}: BarFanInput): BarFan | null {
  const hBars = horizonBars ?? DEFAULT_FAN_HORIZON_BARS[tf];
  if (!Number.isInteger(hBars) || hBars < 1) return null;
  if (
    lookbackBars !== undefined &&
    (!Number.isInteger(lookbackBars) || lookbackBars < 2)
  ) {
    return null;
  }

  const sorted = cleanSortedPoints(closes).filter((p) => p.date <= todayJst);
  if (sorted.length === 0) return null;

  const anchor = sorted[sorted.length - 1];
  if (kind === "pct" && anchor.value === 0) return null;

  let lookbackSlice: DatePoint[];
  if (lookbackBars !== undefined) {
    lookbackSlice = sorted.slice(Math.max(0, sorted.length - lookbackBars));
  } else if (tf === "y") {
    lookbackSlice = sorted;
  } else {
    const cutoff = addBars(todayJst, "y", -5);
    lookbackSlice = sorted.filter((p) => p.date >= cutoff);
  }

  const minSample = MIN_BAR_FAN_SAMPLE[tf];
  if (lookbackSlice.length <= hBars) return null;

  const apply = (q: number): number =>
    kind === "pct" ? anchor.value * (1 + q) : anchor.value + q;

  const points: BarFanPoint[] = [];
  let minN = Number.POSITIVE_INFINITY;

  for (let h = 1; h <= hBars; h++) {
    const deltas: number[] = [];
    for (let i = 0; i + h < lookbackSlice.length; i++) {
      const v0 = lookbackSlice[i].value;
      const v1 = lookbackSlice[i + h].value;
      let delta: number;
      if (kind === "pct") {
        if (v0 === 0) continue;
        delta = (v1 - v0) / v0;
      } else {
        delta = v1 - v0;
      }
      if (Number.isFinite(delta)) {
        deltas.push(delta);
      }
    }

    if (deltas.length < minSample) {
      return null;
    }
    if (deltas.length < minN) {
      minN = deltas.length;
    }

    deltas.sort((a, b) => a - b);
    points.push({
      date: addBars(todayJst, tf, h),
      horizonBars: h,
      p05: apply(quantileSorted(deltas, 0.05)),
      p25: apply(quantileSorted(deltas, 0.25)),
      p50: apply(quantileSorted(deltas, 0.5)),
      p75: apply(quantileSorted(deltas, 0.75)),
      p95: apply(quantileSorted(deltas, 0.95)),
    });
  }

  return {
    tf,
    kind,
    anchorDate: anchor.date,
    anchorValue: anchor.value,
    n: Number.isFinite(minN) ? minN : 0,
    points,
  };
}
