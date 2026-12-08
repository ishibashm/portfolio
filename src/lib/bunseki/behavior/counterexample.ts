import { addDays, diffDays } from "../anomalyRules";
import type { DatePoint } from "../correlation";
import { percentileOf } from "../decisionStats";
import { RANGES } from "../timeline";

export interface CrowdCounterExampleOptions {
  readonly windowYears?: number;
  readonly tailPct?: number;
  readonly horizonWeeks?: number;
  readonly horizonMonths?: number;
  readonly minSamples?: number;
}

export interface CrowdCounterExampleResult {
  readonly n: number;
  readonly continuedCount: number;
  readonly continuedPct: number | null;
  readonly enough: boolean;
  readonly word: string;
}

const DEFAULT_WINDOW_YEARS = 5;
const DEFAULT_TAIL_PCT = 10;
const DEFAULT_HORIZON_WEEKS = 13;
const DEFAULT_MIN_SAMPLES = 20;
const WEEKLY_HORIZON_TOLERANCE_DAYS = 10;
const MONTHLY_HORIZON_TOLERANCE_DAYS = 15;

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

function shiftIsoMonths(iso: string, deltaMonths: number): string {
  const y = Number(iso.slice(0, 4));
  const m = Number(iso.slice(5, 7));
  const d = Number(iso.slice(8, 10));
  const totalMonths = y * 12 + (m - 1) + deltaMonths;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = (totalMonths % 12) + 1;
  const lastDay = new Date(Date.UTC(targetYear, targetMonth, 0)).getUTCDate();
  const clampedDay = Math.min(d, lastDay);
  return `${String(targetYear).padStart(4, "0")}-${String(targetMonth).padStart(2, "0")}-${String(clampedDay).padStart(2, "0")}`;
}

function findHorizonPoint(
  sorted: readonly DatePoint[],
  startIndex: number,
  targetDate: string,
  toleranceDays: number,
): DatePoint | null {
  const originDate = sorted[startIndex].date;
  let best: DatePoint | null = null;
  let bestAbsDiff = Number.POSITIVE_INFINITY;

  for (let j = startIndex + 1; j < sorted.length; j++) {
    const candidate = sorted[j];
    const diff = diffDays(targetDate, candidate.date);
    const absDiff = Math.abs(diff);
    if (absDiff <= toleranceDays && candidate.date > originDate) {
      if (absDiff < bestAbsDiff) {
        bestAbsDiff = absDiff;
        best = candidate;
      }
    }
    if (diff > toleranceDays) {
      break;
    }
  }
  return best;
}

/**
 * 先読みなし（その時点までの過去 windowYears 年の分布のみ）で、
 * 上位または下位 tailPct% の端に入った観測のうち、
 * その後 horizonWeeks 週（または horizonMonths か月）でさらに同じ向きに動き続けた割合を集計する。
 *
 * n < minSamples（既定 20）では enough: false とし割合の数値は伏せる。
 */
export function crowdCounterExample(
  points: readonly DatePoint[],
  options: CrowdCounterExampleOptions = {},
): CrowdCounterExampleResult {
  const windowYears = options.windowYears ?? DEFAULT_WINDOW_YEARS;
  const tailPct = options.tailPct ?? DEFAULT_TAIL_PCT;
  const minSamples = options.minSamples ?? DEFAULT_MIN_SAMPLES;
  const useMonths = options.horizonMonths !== undefined;
  const horizonMonths = options.horizonMonths;
  const horizonWeeks =
    options.horizonWeeks ?? (useMonths ? undefined : DEFAULT_HORIZON_WEEKS);

  if (
    !Number.isFinite(windowYears) ||
    windowYears <= 0 ||
    !Number.isFinite(tailPct) ||
    tailPct <= 0 ||
    tailPct >= 50 ||
    !Number.isInteger(minSamples) ||
    minSamples < 1 ||
    (useMonths &&
      (!Number.isFinite(horizonMonths) || (horizonMonths ?? 0) <= 0)) ||
    (!useMonths && (!Number.isFinite(horizonWeeks) || (horizonWeeks ?? 0) <= 0))
  ) {
    return {
      n: 0,
      continuedCount: 0,
      continuedPct: null,
      enough: false,
      word: "例が少ない（n=0）",
    };
  }

  const sorted = cleanSortedPoints(points);
  if (sorted.length < 2) {
    return {
      n: 0,
      continuedCount: 0,
      continuedPct: null,
      enough: false,
      word: "例が少ない（n=0）",
    };
  }

  const windowDays =
    windowYears === 5
      ? RANGES["5y"].days
      : Math.max(1, Math.round(windowYears * 365.25));
  const minWindowSpanDays = Math.round(Math.min(windowYears, 3) * 365);

  let n = 0;
  let continuedCount = 0;
  let left = 0;

  for (let i = 0; i < sorted.length; i++) {
    const curr = sorted[i];
    const fromDate = addDays(curr.date, -windowDays);
    while (left < i && sorted[left].date < fromDate) {
      left += 1;
    }

    const spanDays = diffDays(sorted[left].date, curr.date);
    if (spanDays < minWindowSpanDays) continue;

    // 先読みなし：left..i の観測値のみでその時点の分位を計算
    const windowValues: number[] = [];
    for (let k = left; k <= i; k++) {
      windowValues.push(sorted[k].value);
    }
    const pct = percentileOf(curr.value, windowValues);
    if (!pct) continue;

    const isUpperTail = pct.percentile >= 100 - tailPct;
    const isLowerTail = pct.percentile <= tailPct;
    if (!isUpperTail && !isLowerTail) continue;

    const targetDate = useMonths
      ? shiftIsoMonths(curr.date, horizonMonths!)
      : addDays(curr.date, horizonWeeks! * 7);
    const toleranceDays = useMonths
      ? MONTHLY_HORIZON_TOLERANCE_DAYS
      : WEEKLY_HORIZON_TOLERANCE_DAYS;

    const future = findHorizonPoint(sorted, i, targetDate, toleranceDays);
    if (!future) continue;

    n += 1;
    if (
      (isUpperTail && future.value > curr.value) ||
      (isLowerTail && future.value < curr.value)
    ) {
      continuedCount += 1;
    }
  }

  const enough = n >= minSamples;
  if (!enough) {
    return {
      n,
      continuedCount,
      continuedPct: null,
      enough: false,
      word: `例が少ない（n=${n}）`,
    };
  }

  const continuedPct = Math.round((continuedCount / n) * 1000) / 10;
  const displayPct = Math.round(continuedPct);

  return {
    n,
    continuedCount,
    continuedPct,
    enough: true,
    word: `端にいても、その後さらに同じ向きに動いた例が ${displayPct}%（n=${n}）あります（過去の記録であり、将来を示すものではありません）`,
  };
}
