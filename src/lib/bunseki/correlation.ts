import { previousCalendarMonth } from "./decisionSources";
import type { ChangeKind, SeriesFrequency } from "./timeline";

export interface DatePoint {
  readonly date: string;
  readonly value: number;
}

export type CorrelationBasis = SeriesFrequency;

export interface CorrelationSeriesInput {
  readonly id: string;
  readonly frequency: SeriesFrequency;
  readonly levels: readonly DatePoint[];
  readonly kind: ChangeKind;
  readonly scale?: number;
}

export interface CorrelationCell {
  readonly r: number | null;
  readonly n: number;
  readonly p: number | null;
  readonly significant: boolean;
  readonly basis: CorrelationBasis;
}

function sortByDate(points: readonly DatePoint[]): DatePoint[] {
  return [...points].sort((a, b) => a.date.localeCompare(b.date));
}

export function changesOf(
  points: readonly DatePoint[],
  kind: ChangeKind,
  scale = 1,
): { date: string; value: number }[] {
  const sorted = sortByDate(points);
  if (kind === "level") {
    return sorted.map((p) => ({ date: p.date, value: p.value * scale }));
  }

  const out: { date: string; value: number }[] = [];
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1];
    const curr = sorted[i];
    if (kind === "pct") {
      if (prev.value === 0) continue;
      const v = (curr.value / prev.value - 1) * 100 * scale;
      if (Number.isFinite(v)) {
        out.push({ date: curr.date, value: v });
      }
    } else {
      const v = (curr.value - prev.value) * scale;
      if (Number.isFinite(v)) {
        out.push({ date: curr.date, value: v });
      }
    }
  }
  return out;
}

export function resampleToDates(
  points: readonly DatePoint[],
  dates: readonly string[],
): { date: string; value: number }[] {
  const sortedPoints = sortByDate(points);
  const sortedDates = [...dates].sort((a, b) => a.localeCompare(b));
  const out: { date: string; value: number }[] = [];

  let pIdx = 0;
  let lastVal: number | null = null;
  for (const d of sortedDates) {
    while (pIdx < sortedPoints.length && sortedPoints[pIdx].date <= d) {
      lastVal = sortedPoints[pIdx].value;
      pIdx += 1;
    }
    if (lastVal !== null) {
      out.push({ date: d, value: lastVal });
    }
  }
  return out;
}

function sumBetweenDates(
  points: readonly DatePoint[],
  dates: readonly string[],
  scale: number,
): { date: string; value: number }[] {
  const sortedPoints = sortByDate(points);
  const sortedDates = [...dates].sort((a, b) => a.localeCompare(b));
  const out: { date: string; value: number }[] = [];

  let pIdx = 0;
  for (let i = 1; i < sortedDates.length; i++) {
    const prevDate = sortedDates[i - 1];
    const currDate = sortedDates[i];
    while (pIdx < sortedPoints.length && sortedPoints[pIdx].date <= prevDate) {
      pIdx += 1;
    }
    let sum = 0;
    let count = 0;
    while (pIdx < sortedPoints.length && sortedPoints[pIdx].date <= currDate) {
      sum += sortedPoints[pIdx].value;
      count += 1;
      pIdx += 1;
    }
    if (count > 0) {
      out.push({ date: currDate, value: sum * scale });
    }
  }
  return out;
}

/**
 * 日次・週次の観測列から「各月の最終観測値」を抽出し、月の初日（YYYY-MM-01）に配置する。
 * 観測値が1件もない月は出力しない（前月からの繰り越しは行わない）。
 */
export function resampleToMonthEnd(
  points: readonly DatePoint[],
): { date: string; value: number }[] {
  const sorted = sortByDate(points);
  const byMonth = new Map<string, number>();
  for (const p of sorted) {
    if (!Number.isFinite(p.value)) continue;
    const monthKey = `${p.date.slice(0, 7)}-01`;
    byMonth.set(monthKey, p.value);
  }
  return Array.from(byMonth.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, value]) => ({ date, value }));
}

function sumByMonth(
  points: readonly DatePoint[],
  scale: number,
): { date: string; value: number }[] {
  const sorted = sortByDate(points);
  const byMonth = new Map<string, number>();
  for (const p of sorted) {
    if (!Number.isFinite(p.value)) continue;
    const monthKey = `${p.date.slice(0, 7)}-01`;
    byMonth.set(monthKey, (byMonth.get(monthKey) ?? 0) + p.value);
  }
  return Array.from(byMonth.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, sum]) => ({ date, value: sum * scale }));
}

/**
 * 月次点（YYYY-MM-01）どうしの連続する前月比・前月差を作る。
 * 前月が欠けている月は 2 か月以上の変化になるため除外する。
 */
export function monthlyChangesOf(
  monthlyPoints: readonly DatePoint[],
  kind: ChangeKind,
  scale = 1,
): { date: string; value: number }[] {
  const sorted = sortByDate(monthlyPoints);
  if (kind === "level") {
    return sorted.map((p) => ({ date: p.date, value: p.value * scale }));
  }

  const byMonth = new Map<string, number>();
  for (const p of sorted) {
    if (!Number.isFinite(p.value)) continue;
    const monthKey = `${p.date.slice(0, 7)}-01`;
    byMonth.set(monthKey, p.value);
  }

  const months = Array.from(byMonth.keys()).sort((a, b) => a.localeCompare(b));
  const out: { date: string; value: number }[] = [];
  for (const currMonth of months) {
    const prevMonth = previousCalendarMonth(currMonth);
    const prevVal = byMonth.get(prevMonth);
    const currVal = byMonth.get(currMonth);
    if (prevVal === undefined || currVal === undefined) continue;
    if (kind === "pct") {
      if (prevVal === 0) continue;
      const v = (currVal / prevVal - 1) * 100 * scale;
      if (Number.isFinite(v)) {
        out.push({ date: currMonth, value: v });
      }
    } else {
      const v = (currVal - prevVal) * scale;
      if (Number.isFinite(v)) {
        out.push({ date: currMonth, value: v });
      }
    }
  }
  return out;
}

function toMonthlyChanges(series: CorrelationSeriesInput): DatePoint[] {
  const scale = series.scale ?? 1;
  if (series.frequency === "monthly") {
    return monthlyChangesOf(series.levels, series.kind, scale);
  }
  if (series.kind === "level") {
    return sumByMonth(series.levels, scale);
  }
  return monthlyChangesOf(
    resampleToMonthEnd(series.levels),
    series.kind,
    scale,
  );
}

// Lanczos approximation for ln(Gamma(z))
function logGamma(z: number): number {
  const g = 7;
  const p = [
    0.99999999999980993, 676.5203681218851, -1259.1392167224028,
    771.32342877765313, -176.61502916214059, 12.507343278686905,
    -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
  ];
  if (z < 0.5) {
    return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z);
  }
  const zm = z - 1;
  let x = p[0];
  for (let i = 1; i < p.length; i++) {
    x += p[i] / (zm + i);
  }
  const t = zm + g + 0.5;
  return (
    0.5 * Math.log(2 * Math.PI) + (zm + 0.5) * Math.log(t) - t + Math.log(x)
  );
}

// Lentz's continued fraction for regularized incomplete beta function
function betacf(a: number, b: number, x: number): number {
  const MAX_ITER = 200;
  const EPS = 3e-12;
  const FPMIN = 1e-30;

  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < FPMIN) d = FPMIN;
  d = 1 / d;
  let h = d;

  for (let m = 1; m <= MAX_ITER; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    h *= d * c;

    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < EPS) break;
  }

  return h;
}

export function regularizedIncompleteBeta(
  x: number,
  a: number,
  b: number,
): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(
    logGamma(a + b) -
      logGamma(a) -
      logGamma(b) +
      a * Math.log(x) +
      b * Math.log(1 - x),
  );
  if (x < (a + 1) / (a + b + 2)) {
    return (bt * betacf(a, b, x)) / a;
  }
  return 1 - (bt * betacf(b, a, 1 - x)) / b;
}

export function studentTTwoSidedP(t: number, df: number): number | null {
  if (!Number.isFinite(t) || !Number.isFinite(df) || df <= 0) return null;
  if (t === 0) return 1;
  const x = df / (df + t * t);
  const p = regularizedIncompleteBeta(x, df / 2, 0.5);
  return Math.max(0, Math.min(1, p));
}

export function pearson(
  xs: readonly number[],
  ys: readonly number[],
): number | null {
  const n = xs.length;
  if (n !== ys.length || n < 2) return null;

  let sumX = 0;
  let sumY = 0;
  for (let i = 0; i < n; i++) {
    sumX += xs[i];
    sumY += ys[i];
  }
  const meanX = sumX / n;
  const meanY = sumY / n;

  let cov = 0;
  let varX = 0;
  let varY = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - meanX;
    const dy = ys[i] - meanY;
    cov += dx * dy;
    varX += dx * dx;
    varY += dy * dy;
  }

  const denom = Math.sqrt(varX * varY);
  if (denom === 0 || !Number.isFinite(denom)) return null;
  const r = cov / denom;
  return Math.max(-1, Math.min(1, r));
}

export function pValueForR(r: number, n: number): number | null {
  if (n < 3 || !Number.isFinite(r)) return null;
  if (Math.abs(r) >= 1) return 0;
  const t = r * Math.sqrt((n - 2) / (1 - r * r));
  return studentTTwoSidedP(t, n - 2);
}

function innerJoin(
  a: readonly DatePoint[],
  b: readonly DatePoint[],
): { xs: number[]; ys: number[] } {
  const bMap = new Map<string, number>();
  for (const p of b) {
    bMap.set(p.date, p.value);
  }
  const xs: number[] = [];
  const ys: number[] = [];
  for (const p of a) {
    const bv = bMap.get(p.date);
    if (bv !== undefined) {
      xs.push(p.value);
      ys.push(bv);
    }
  }
  return { xs, ys };
}

function pairSeries(
  a: CorrelationSeriesInput,
  b: CorrelationSeriesInput,
): { xs: number[]; ys: number[]; basis: CorrelationBasis } {
  const scaleA = a.scale ?? 1;
  const scaleB = b.scale ?? 1;

  if (a.frequency === "monthly" || b.frequency === "monthly") {
    const ca = toMonthlyChanges(a);
    const cb = toMonthlyChanges(b);
    return { ...innerJoin(ca, cb), basis: "monthly" };
  }

  if (a.frequency === "daily" && b.frequency === "daily") {
    const ca = changesOf(a.levels, a.kind, scaleA);
    const cb = changesOf(b.levels, b.kind, scaleB);
    return { ...innerJoin(ca, cb), basis: "daily" };
  }

  if (a.frequency === "weekly" && b.frequency === "weekly") {
    const ca = changesOf(a.levels, a.kind, scaleA);
    const cb = changesOf(b.levels, b.kind, scaleB);
    return { ...innerJoin(ca, cb), basis: "weekly" };
  }

  const weekly = a.frequency === "weekly" ? a : b;
  const daily = a.frequency === "daily" ? a : b;
  const weeklyScale = weekly.scale ?? 1;
  const dailyScale = daily.scale ?? 1;

  const wSorted = sortByDate(weekly.levels);
  const wDates = wSorted.map((p) => p.date);
  const wChanges = changesOf(wSorted, weekly.kind, weeklyScale);

  const dChanges =
    daily.kind === "level"
      ? sumBetweenDates(daily.levels, wDates, dailyScale)
      : changesOf(
          resampleToDates(daily.levels, wDates),
          daily.kind,
          dailyScale,
        );

  const joined =
    a.frequency === "weekly"
      ? innerJoin(wChanges, dChanges)
      : innerJoin(dChanges, wChanges);

  return { ...joined, basis: "weekly" };
}

export function correlationMatrix(
  series: readonly CorrelationSeriesInput[],
): CorrelationCell[][] {
  const len = series.length;
  const matrix: CorrelationCell[][] = Array.from(
    { length: len },
    () => new Array<CorrelationCell>(len),
  );

  for (let i = 0; i < len; i++) {
    const si = series[i];
    const selfChanges =
      si.frequency === "monthly"
        ? monthlyChangesOf(si.levels, si.kind, si.scale ?? 1)
        : changesOf(si.levels, si.kind, si.scale ?? 1);
    matrix[i][i] = {
      r: 1,
      n: selfChanges.length,
      p: 0,
      significant: true,
      basis: si.frequency,
    };

    for (let j = i + 1; j < len; j++) {
      const sj = series[j];
      const { xs, ys, basis } = pairSeries(si, sj);
      const n = xs.length;
      let cell: CorrelationCell;
      if (n < 10) {
        cell = { r: null, n, p: null, significant: false, basis };
      } else {
        const r = pearson(xs, ys);
        const p = r === null ? null : pValueForR(r, n);
        cell = {
          r,
          n,
          p,
          significant: p !== null && p < 0.05,
          basis,
        };
      }
      matrix[i][j] = cell;
      matrix[j][i] = cell;
    }
  }

  return matrix;
}
