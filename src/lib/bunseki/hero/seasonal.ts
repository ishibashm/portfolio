import { addDays } from "../anomalyRules";
import { tfBucketKey, type Tf } from "../chart/timeframe";
import type { DatePoint } from "../correlation";
import { previousCalendarMonth } from "../decisionSources";
import { RANGES } from "../timeline";
import type { WeatherDay } from "../weatherHistory";
import type { HeroAxis } from "./axis";
import { quantileSorted } from "./stats";

const FIVE_YEAR_DAYS = RANGES["5y"].days;
const CLIMATOLOGY_HALF_WINDOW_DAYS = 3;
export const MIN_SEASONAL_YEARS = 3;

export type DailyTempInput = DatePoint | Pick<WeatherDay, "date" | "tempMean">;

export interface ClimatologyPoint {
  readonly date: string;
  readonly p25: number | null;
  readonly p50: number | null;
  readonly p75: number | null;
  readonly years: number;
}

export interface MonthlySeasonBandPoint {
  readonly date: string;
  readonly p25: number;
  readonly p50: number;
  readonly p75: number;
  readonly n: number;
}

export interface MonthlySeasonBand {
  readonly kind: "pct" | "diff";
  readonly anchorDate: string;
  readonly anchorValue: number;
  readonly points: readonly MonthlySeasonBandPoint[];
}

function extractTempValue(item: DailyTempInput): number | null {
  if ("value" in item) {
    return Number.isFinite(item.value) ? item.value : null;
  }
  return item.tempMean !== null && Number.isFinite(item.tempMean)
    ? item.tempMean
    : null;
}

/**
 * 過去の同じ暦日（±3日）の気温分布（25/50/75分位）を、軸の各日付について返す。
 * 最大5年の過去データを使い、年数が3未満の日は欠損（p25/p50/p75 = null）とする。
 */
export function climatologyBand(
  dailyTemps: readonly DailyTempInput[],
  todayJst: string,
  axis: HeroAxis,
): ClimatologyPoint[] {
  const from5y = addDays(todayJst, -FIVE_YEAR_DAYS);

  const byDate = new Map<string, number>();
  for (const item of dailyTemps) {
    if (item.date > todayJst || item.date < from5y) continue;
    const val = extractTempValue(item);
    if (val === null) continue;
    byDate.set(item.date, val);
  }

  const buckets = new Map<string, { values: number[]; years: Set<number> }>();

  for (const [obsDate, temp] of byDate.entries()) {
    for (
      let delta = -CLIMATOLOGY_HALF_WINDOW_DAYS;
      delta <= CLIMATOLOGY_HALF_WINDOW_DAYS;
      delta++
    ) {
      const target = delta === 0 ? obsDate : addDays(obsDate, delta);
      const md = target.slice(5, 10);
      const cycleYear = Number(target.slice(0, 4));
      let bucket = buckets.get(md);
      if (!bucket) {
        bucket = { values: [], years: new Set<number>() };
        buckets.set(md, bucket);
      }
      bucket.values.push(temp);
      bucket.years.add(cycleYear);
    }
  }

  const statsByMd = new Map<
    string,
    {
      p25: number | null;
      p50: number | null;
      p75: number | null;
      years: number;
    }
  >();

  for (const [md, bucket] of buckets.entries()) {
    const years = bucket.years.size;
    if (years < MIN_SEASONAL_YEARS || bucket.values.length === 0) {
      statsByMd.set(md, { p25: null, p50: null, p75: null, years });
    } else {
      const sorted = [...bucket.values].sort((a, b) => a - b);
      statsByMd.set(md, {
        p25: quantileSorted(sorted, 0.25),
        p50: quantileSorted(sorted, 0.5),
        p75: quantileSorted(sorted, 0.75),
        years,
      });
    }
  }

  const out: ClimatologyPoint[] = [];
  for (let cur = axis.from; cur <= axis.to; cur = addDays(cur, 1)) {
    const md = cur.slice(5, 10);
    let stat = statsByMd.get(md);
    if (md === "02-29" && (!stat || stat.years < MIN_SEASONAL_YEARS)) {
      stat = statsByMd.get("02-28");
    }
    if (!stat) {
      out.push({ date: cur, p25: null, p50: null, p75: null, years: 0 });
    } else {
      out.push({
        date: cur,
        p25: stat.p25,
        p50: stat.p50,
        p75: stat.p75,
        years: stat.years,
      });
    }
  }

  return out;
}

/**
 * 日次の平年帯（ClimatologyPoint[]）を指定足（週・月・年）の期間平均へ集計する。
 * 日足（"d"）は入力をそのまま返す。
 */
export function aggregateClimatologyBand(
  points: readonly ClimatologyPoint[],
  tf: Tf,
): ClimatologyPoint[] {
  if (tf === "d" || points.length === 0) {
    return [...points];
  }

  const out: ClimatologyPoint[] = [];
  let curKey = "";
  let curDate = "";
  let sum25 = 0;
  let sum50 = 0;
  let sum75 = 0;
  let validCount = 0;
  let maxYears = 0;
  let hasBucket = false;

  const flush = () => {
    if (!hasBucket) return;
    if (validCount > 0) {
      out.push({
        date: curDate,
        p25: sum25 / validCount,
        p50: sum50 / validCount,
        p75: sum75 / validCount,
        years: maxYears,
      });
    } else {
      out.push({
        date: curDate,
        p25: null,
        p50: null,
        p75: null,
        years: maxYears,
      });
    }
  };

  for (const pt of points) {
    const key = tfBucketKey(pt.date, tf);
    if (!hasBucket) {
      hasBucket = true;
      curKey = key;
    } else if (key !== curKey) {
      flush();
      curKey = key;
      sum25 = 0;
      sum50 = 0;
      sum75 = 0;
      validCount = 0;
      maxYears = 0;
    }
    curDate = pt.date;
    if (pt.years > maxYears) maxYears = pt.years;
    if (pt.p25 !== null && pt.p50 !== null && pt.p75 !== null) {
      sum25 += pt.p25;
      sum50 += pt.p50;
      sum75 += pt.p75;
      validCount += 1;
    }
  }
  flush();

  return out;
}

function nextCalendarMonth(isoMonth: string): string {
  const year = Number(isoMonth.slice(0, 4));
  const month = Number(isoMonth.slice(5, 7));
  if (month === 12) {
    return `${String(year + 1).padStart(4, "0")}-01-01`;
  }
  return `${String(year).padStart(4, "0")}-${String(month + 1).padStart(2, "0")}-01`;
}

/**
 * 月次系列の「同じ暦月の前月比（pct、景況感DIは差 diff）」の過去分布（25/50/75分位）を求め、
 * 最新月以降の各月について最新値から伸ばした例年の幅（帯）を返す。
 * 必要な暦月の標本が3年未満なら null。
 */
export function monthlySeasonBand(
  monthlyPoints: readonly DatePoint[],
  axis: HeroAxis,
  kind: "pct" | "diff" = "pct",
): MonthlySeasonBand | null {
  const byMonth = new Map<string, number>();
  for (const p of monthlyPoints) {
    if (!Number.isFinite(p.value)) continue;
    const monthKey = `${p.date.slice(0, 7)}-01`;
    if (monthKey > axis.today) continue;
    byMonth.set(monthKey, p.value);
  }

  const months = Array.from(byMonth.keys()).sort((a, b) => a.localeCompare(b));
  if (months.length === 0) return null;

  const latestDate = months[months.length - 1];
  const latestValue = byMonth.get(latestDate)!;

  const buckets: number[][] = Array.from({ length: 12 }, () => []);
  for (const currMonth of months) {
    const prevMonth = previousCalendarMonth(currMonth);
    const prevVal = byMonth.get(prevMonth);
    const currVal = byMonth.get(currMonth);
    if (prevVal === undefined || currVal === undefined) continue;

    let delta: number;
    if (kind === "pct") {
      if (prevVal === 0) continue;
      delta = (currVal - prevVal) / prevVal;
    } else {
      delta = currVal - prevVal;
    }
    if (!Number.isFinite(delta)) continue;

    const calMonth = Number(currMonth.slice(5, 7));
    if (calMonth >= 1 && calMonth <= 12) {
      buckets[calMonth - 1].push(delta);
    }
  }

  const targetMonths: string[] = [];
  for (
    let cur = nextCalendarMonth(latestDate);
    cur <= axis.to;
    cur = nextCalendarMonth(cur)
  ) {
    targetMonths.push(cur);
  }
  if (targetMonths.length === 0) return null;

  const resultPoints: MonthlySeasonBandPoint[] = [];
  let prevP25 = latestValue;
  let prevP50 = latestValue;
  let prevP75 = latestValue;

  for (const targetMonth of targetMonths) {
    const calMonth = Number(targetMonth.slice(5, 7));
    const sample = buckets[calMonth - 1];
    if (!sample || sample.length < MIN_SEASONAL_YEARS) {
      return null;
    }

    const sorted = [...sample].sort((a, b) => a - b);
    const q25 = quantileSorted(sorted, 0.25);
    const q50 = quantileSorted(sorted, 0.5);
    const q75 = quantileSorted(sorted, 0.75);

    const p25 = kind === "pct" ? prevP25 * (1 + q25) : prevP25 + q25;
    const p50 = kind === "pct" ? prevP50 * (1 + q50) : prevP50 + q50;
    const p75 = kind === "pct" ? prevP75 * (1 + q75) : prevP75 + q75;

    resultPoints.push({
      date: targetMonth,
      p25,
      p50,
      p75,
      n: sample.length,
    });

    prevP25 = p25;
    prevP50 = p50;
    prevP75 = p75;
  }

  return {
    kind,
    anchorDate: latestDate,
    anchorValue: latestValue,
    points: resultPoints,
  };
}
