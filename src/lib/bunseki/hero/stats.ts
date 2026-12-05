import { addDays } from "../anomalyRules";
import type { DatePoint } from "../correlation";
import { MIN_PERCENTILE_SAMPLE, percentileOf } from "../decisionStats";
import { RANGES } from "../timeline";

const FIVE_YEAR_DAYS = RANGES["5y"].days;

export type PositionWord = "高い方" | "低い方" | "いつもの範囲";
export type TrendWord = "上向き" | "横ばい" | "下向き";
export type VolatilityWord = "荒れている" | "ふつう" | "静か";

export interface PositionResult {
  readonly word: PositionWord;
  readonly percentile: number;
  readonly n: number;
}

export interface SmaSlopeResult {
  readonly word: TrendWord;
  readonly diff: number;
  readonly absPercentile: number;
  readonly n: number;
}

export interface VolatilityResult {
  readonly word: VolatilityWord;
  readonly sd: number;
  readonly percentile: number;
  readonly n: number;
}

export interface RegimeResult {
  readonly trend: TrendWord;
  readonly vol: VolatilityWord;
  readonly text: string;
  readonly slope: SmaSlopeResult;
  readonly volatility: VolatilityResult;
}

/**
 * 昇順ソート済み配列の分位（線形補間・Hyndman-Fan type 7）。
 * sortedAsc は空でないこと。
 */
export function quantileSorted(
  sortedAsc: readonly number[],
  q: number,
): number {
  const n = sortedAsc.length;
  if (n === 1) return sortedAsc[0];
  const clamped = Math.max(0, Math.min(1, q));
  const pos = clamped * (n - 1);
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return sortedAsc[lo];
  return sortedAsc[lo] + (sortedAsc[hi] - sortedAsc[lo]) * (pos - lo);
}

function cleanSortedPoints(points: readonly DatePoint[]): DatePoint[] {
  const byDate = new Map<string, number>();
  for (const p of points) {
    if (!Number.isFinite(p.value)) continue;
    byDate.set(p.date, p.value);
  }
  return Array.from(byDate.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, value]) => ({ date, value }));
}

/**
 * 過去5年標本に対する現在位置の言葉を返す。
 * 分位 ≥80 →「高い方」、≤20 →「低い方」、他 →「いつもの範囲」。
 * 標本数が MIN_PERCENTILE_SAMPLE(10) 未満なら null。
 */
export function positionWord(
  value: number,
  sample: readonly number[],
): PositionResult | null {
  const pct = percentileOf(value, sample);
  if (!pct) return null;

  let word: PositionWord;
  if (pct.percentile >= 80) {
    word = "高い方";
  } else if (pct.percentile <= 20) {
    word = "低い方";
  } else {
    word = "いつもの範囲";
  }

  return {
    word,
    percentile: pct.percentile,
    n: pct.n,
  };
}

/**
 * 観測点ベースの単純移動平均（n 観測）。
 */
export function sma(points: readonly DatePoint[], n: number): DatePoint[] {
  if (!Number.isInteger(n) || n < 1) return [];
  const sorted = cleanSortedPoints(points);
  if (sorted.length < n) return [];

  const out: DatePoint[] = [];
  let sum = 0;
  for (let i = 0; i < sorted.length; i++) {
    sum += sorted[i].value;
    if (i >= n) {
      sum -= sorted[i - n].value;
    }
    if (i >= n - 1) {
      out.push({
        date: sorted[i].date,
        value: sum / n,
      });
    }
  }
  return out;
}

/**
 * n 観測移動平均の lookback 観測前との差を、過去5年の同じ差の絶対値分布で分位にし、
 * 下位20%以内（または差が0）なら「横ばい」、正なら「上向き」、負なら「下向き」。
 */
export function smaSlopeWord(
  points: readonly DatePoint[],
  n = 20,
  lookback = 5,
): SmaSlopeResult | null {
  if (!Number.isInteger(lookback) || lookback < 1) return null;
  const ma = sma(points, n);
  if (ma.length <= lookback) return null;

  const latestDate = ma[ma.length - 1].date;
  const from5y = addDays(latestDate, -FIVE_YEAR_DAYS);

  const diffs: number[] = [];
  for (let i = lookback; i < ma.length; i++) {
    if (ma[i].date < from5y) continue;
    const d = ma[i].value - ma[i - lookback].value;
    if (Number.isFinite(d)) {
      diffs.push(d);
    }
  }

  if (diffs.length < MIN_PERCENTILE_SAMPLE) return null;

  const latestDiff = diffs[diffs.length - 1];
  const absSample = diffs.map((d) => Math.abs(d));
  const pct = percentileOf(Math.abs(latestDiff), absSample);
  if (!pct) return null;

  let word: TrendWord;
  if (latestDiff === 0 || pct.percentile <= 20) {
    word = "横ばい";
  } else if (latestDiff > 0) {
    word = "上向き";
  } else {
    word = "下向き";
  }

  return {
    word,
    diff: latestDiff,
    absPercentile: pct.percentile,
    n: pct.n,
  };
}

function stdDev(
  values: readonly number[],
  start: number,
  count: number,
): number {
  let sum = 0;
  for (let i = start; i < start + count; i++) {
    sum += values[i];
  }
  const mean = sum / count;
  let sq = 0;
  for (let i = start; i < start + count; i++) {
    const d = values[i] - mean;
    sq += d * d;
  }
  return Math.sqrt(sq / count);
}

/**
 * 直近 n 観測の変化率（kind="diff" なら差）の標準偏差を、
 * 過去5年のローリング n 観測の同じ標準偏差の分布で分位にし、
 * ≥80「荒れている」、≤20「静か」、他「ふつう」を返す。
 */
export function volatilityWord(
  points: readonly DatePoint[],
  n = 20,
  kind: "pct" | "diff" = "pct",
): VolatilityResult | null {
  if (!Number.isInteger(n) || n < 2) return null;
  const sorted = cleanSortedPoints(points);
  if (sorted.length <= n) return null;

  const changes: DatePoint[] = [];
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1].value;
    const curr = sorted[i].value;
    let c: number;
    if (kind === "pct") {
      if (prev === 0) continue;
      c = ((curr - prev) / prev) * 100;
    } else {
      c = curr - prev;
    }
    if (Number.isFinite(c)) {
      changes.push({ date: sorted[i].date, value: c });
    }
  }

  if (changes.length < n) return null;

  const latestDate = changes[changes.length - 1].date;
  const from5y = addDays(latestDate, -FIVE_YEAR_DAYS);
  const changeVals = changes.map((c) => c.value);

  const rollingSds: number[] = [];
  for (let i = n - 1; i < changes.length; i++) {
    if (changes[i].date < from5y) continue;
    const sd = stdDev(changeVals, i - n + 1, n);
    if (Number.isFinite(sd)) {
      rollingSds.push(sd);
    }
  }

  if (rollingSds.length < MIN_PERCENTILE_SAMPLE) return null;

  const latestSd = rollingSds[rollingSds.length - 1];
  const pct = percentileOf(latestSd, rollingSds);
  if (!pct) return null;

  let word: VolatilityWord;
  if (pct.percentile >= 80) {
    word = "荒れている";
  } else if (pct.percentile <= 20) {
    word = "静か";
  } else {
    word = "ふつう";
  }

  return {
    word,
    sd: latestSd,
    percentile: pct.percentile,
    n: pct.n,
  };
}

/**
 * 移動平均の向きと値動きの荒さをまとめた局面語を返す。標本不足なら null。
 */
export function regimeWords(
  points: readonly DatePoint[],
  kind: "pct" | "diff",
): RegimeResult | null {
  const slope = smaSlopeWord(points);
  const volatility = volatilityWord(points, 20, kind);
  if (!slope || !volatility) return null;

  return {
    trend: slope.word,
    vol: volatility.word,
    text: `${slope.word}・${volatility.word}`,
    slope,
    volatility,
  };
}
