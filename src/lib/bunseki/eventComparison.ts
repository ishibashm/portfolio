import {
  EVENT_DEFS,
  type CalendarEventDay,
  type EventDef,
  type EventId,
} from "./calendarEvents";
import { changesOf, studentTTwoSidedP, type DatePoint } from "./correlation";
import { benjaminiHochberg, compareCorrections, DEFAULT_FDR_Q } from "./fdr";
import type { SeriesFrequency } from "./timeline";
import type { WeatherDay } from "./weatherHistory";

export { compareCorrections };

export const DATE_ALIGNMENT_NOTE =
  "FRB（ドル円・米国10年債）の日付はニューヨーク基準、財務省（日本10年債）・気象庁・暦は日本の日付基準ですが、ここでは同じ暦日（YYYY-MM-DD）どうしを結合して比較しています。月次系列は各月の1日（YYYY-MM-01）に配置し、日次・週次系列との相関では相手を各月の最終観測値にそろえて月次変化どうしを比較しています。";

export const MONTHLY_EXCLUDED_NOTE =
  "月次系列（愛知県 マンション価格指数・景気ウォッチャー 東海DI・CPI 自動車）は月1回の集計値であり、暦日の日次イベント（大安・満月・雨の日など）と粒度が合わないため、イベント日の比較対象から除外しています。";

export function isEventComparisonEligible(frequency: SeriesFrequency): boolean {
  return frequency === "daily";
}

export interface GroupStats {
  readonly n: number;
  readonly mean: number | null;
  readonly median: number | null;
  readonly upRatio: number | null;
}

export interface FlagComparison {
  readonly inGroup: GroupStats;
  readonly outGroup: GroupStats;
  readonly diffMean: number | null;
  readonly welchT: number | null;
  readonly welchP: number | null;
  readonly permP: number | null;
  /** Benjamini–Hochberg 法による調整済み q 値（全体補正前は null） */
  readonly fdrQ?: number | null;
  /** FDR（Benjamini–Hochberg、q=0.05）で補正後も差ありか */
  readonly fdrRejected?: boolean;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function summarizeGroup(vals: readonly number[]): GroupStats {
  const n = vals.length;
  if (n === 0) {
    return { n: 0, mean: null, median: null, upRatio: null };
  }
  let sum = 0;
  let upCount = 0;
  for (const v of vals) {
    sum += v;
    if (v > 0) upCount += 1;
  }
  const sorted = [...vals].sort((a, b) => a - b);
  const mid = Math.floor(n / 2);
  const median =
    n % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;

  return {
    n,
    mean: sum / n,
    median,
    upRatio: upCount / n,
  };
}

function sampleVariance(vals: readonly number[], mean: number): number {
  let sq = 0;
  for (const v of vals) {
    const d = v - mean;
    sq += d * d;
  }
  return sq / (vals.length - 1);
}

export function compareByFlag(
  changes: readonly DatePoint[],
  flag: (date: string) => boolean,
  opts: { permutations?: number; seed?: number } = {},
): FlagComparison {
  const permutations = opts.permutations ?? 2000;
  const seed = opts.seed ?? 20261205;

  const inVals: number[] = [];
  const outVals: number[] = [];
  for (const c of changes) {
    if (flag(c.date)) {
      inVals.push(c.value);
    } else {
      outVals.push(c.value);
    }
  }

  const inGroup = summarizeGroup(inVals);
  const outGroup = summarizeGroup(outVals);
  const diffMean =
    inGroup.mean !== null && outGroup.mean !== null
      ? inGroup.mean - outGroup.mean
      : null;

  if (
    inVals.length < 5 ||
    outVals.length < 5 ||
    inGroup.mean === null ||
    outGroup.mean === null ||
    diffMean === null
  ) {
    return {
      inGroup,
      outGroup,
      diffMean,
      welchT: null,
      welchP: null,
      permP: null,
    };
  }

  const n1 = inVals.length;
  const n2 = outVals.length;
  const v1 = sampleVariance(inVals, inGroup.mean);
  const v2 = sampleVariance(outVals, outGroup.mean);
  const se2 = v1 / n1 + v2 / n2;

  let welchT: number | null = null;
  let welchP: number | null = null;
  if (se2 > 0) {
    welchT = diffMean / Math.sqrt(se2);
    const num = se2 * se2;
    const den = (v1 / n1) ** 2 / (n1 - 1) + (v2 / n2) ** 2 / (n2 - 1);
    const df = den > 0 ? num / den : n1 + n2 - 2;
    welchP = studentTTwoSidedP(welchT, df);
  }

  // Deterministic two-sided permutation test on |diffMean|
  const pooled = [...inVals, ...outVals];
  const total = pooled.length;
  let totalSum = 0;
  for (const v of pooled) totalSum += v;

  const obsAbs = Math.abs(diffMean);
  const rand = mulberry32(seed);
  let extreme = 0;

  for (let p = 0; p < permutations; p++) {
    let sum1 = 0;
    for (let i = 0; i < n1; i++) {
      const j = i + Math.floor(rand() * (total - i));
      const tmp = pooled[i];
      pooled[i] = pooled[j];
      pooled[j] = tmp;
      sum1 += pooled[i];
    }
    const m1 = sum1 / n1;
    const m2 = (totalSum - sum1) / n2;
    if (Math.abs(m1 - m2) >= obsAbs - 1e-12) {
      extreme += 1;
    }
  }

  const permP = (extreme + 1) / (permutations + 1);

  return {
    inGroup,
    outGroup,
    diffMean,
    welchT,
    welchP,
    permP,
  };
}

export type ComparisonTargetId = "usdjpy" | "us10y" | "jp10y";

export interface EventComparisonRow {
  readonly event: EventDef;
  readonly available: boolean;
  readonly byTarget: Record<ComparisonTargetId, FlagComparison | null>;
}

export interface EventComparisonsResult {
  readonly rows: readonly EventComparisonRow[];
  readonly testsCount: number;
  readonly fdrQ: number;
  readonly fdrSignificantCount: number;
  readonly fdrThreshold: number;
}

export interface BuildEventComparisonsParams {
  readonly usdjpy: readonly DatePoint[];
  readonly us10y: readonly DatePoint[];
  readonly jp10y: readonly DatePoint[];
  readonly calendar: readonly CalendarEventDay[];
  readonly weather?: readonly WeatherDay[] | null;
  readonly permutations?: number;
  readonly seed?: number;
}

function calendarFlag(
  day: CalendarEventDay,
  id: Exclude<EventId, "rain">,
): boolean {
  switch (id) {
    case "ichiryu":
      return day.ichiryu;
    case "tensha":
      return day.tensha;
    case "taian":
      return day.taian;
    case "doyou":
      return day.doyou;
    case "setsuiri":
      return day.setsuiri !== null;
    case "fullMoon":
      return day.fullMoon;
    case "newMoon":
      return day.newMoon;
    case "mercuryRetro":
      return day.mercuryRetro;
    case "yearEndRally":
      return day.yearEndRally;
    case "sellInMay":
      return day.sellInMayHalf === "may-oct";
    case "turnOfMonth":
      return day.turnOfMonth;
    case "sqWeek":
      return day.sqWeek;
  }
}

export function buildEventComparisons(
  params: BuildEventComparisonsParams,
): EventComparisonsResult {
  const targetChanges: Record<ComparisonTargetId, DatePoint[]> = {
    usdjpy: changesOf(params.usdjpy, "pct", 1),
    us10y: changesOf(params.us10y, "diff", 100),
    jp10y: changesOf(params.jp10y, "diff", 100),
  };

  const calByDate = new Map<string, CalendarEventDay>();
  for (const d of params.calendar) {
    calByDate.set(d.date, d);
  }

  const precipByDate = new Map<string, number>();
  if (params.weather) {
    for (const w of params.weather) {
      if (w.precip !== null) {
        precipByDate.set(w.date, w.precip);
      }
    }
  }
  const hasWeather = precipByDate.size > 0;

  const opts = {
    permutations: params.permutations ?? 2000,
    seed: params.seed ?? 20261205,
  };

  const targetIds: ComparisonTargetId[] = ["usdjpy", "us10y", "jp10y"];

  const rawRows: EventComparisonRow[] = EVENT_DEFS.map((event) => {
    if (event.id === "rain" && !hasWeather) {
      return {
        event,
        available: false,
        byTarget: { usdjpy: null, us10y: null, jp10y: null },
      };
    }

    const byTarget = {} as Record<ComparisonTargetId, FlagComparison | null>;
    for (const tid of targetIds) {
      const base = targetChanges[tid];
      if (event.id === "rain") {
        const filtered = base.filter((c) => precipByDate.has(c.date));
        const comp = compareByFlag(
          filtered,
          (d) => (precipByDate.get(d) ?? 0) >= 1,
          opts,
        );
        byTarget[tid] = comp;
      } else {
        const filtered = base.filter((c) => calByDate.has(c.date));
        const evId = event.id;
        const comp = compareByFlag(
          filtered,
          (d) => {
            const day = calByDate.get(d);
            return day ? calendarFlag(day, evId) : false;
          },
          opts,
        );
        byTarget[tid] = comp;
      }
    }

    return {
      event,
      available: true,
      byTarget,
    };
  });

  // 各比較の代表 p 値（並べ替え検定 p、無ければ Welch p）を集めて FDR（BH 法）で一括補正する
  const pvalues: number[] = [];
  const pIndexBySlot = new Map<string, number>();

  for (let rIdx = 0; rIdx < rawRows.length; rIdx++) {
    const row = rawRows[rIdx];
    if (!row.available) continue;
    for (const tid of targetIds) {
      const comp = row.byTarget[tid];
      if (!comp) continue;
      const p = comp.permP ?? comp.welchP;
      if (p !== null && Number.isFinite(p)) {
        pIndexBySlot.set(`${rIdx}:${tid}`, pvalues.length);
        pvalues.push(p);
      }
    }
  }

  const bh = benjaminiHochberg(pvalues, DEFAULT_FDR_Q);

  const rows: EventComparisonRow[] = rawRows.map((row, rIdx) => {
    if (!row.available) return row;
    const byTarget = {} as Record<ComparisonTargetId, FlagComparison | null>;
    for (const tid of targetIds) {
      const comp = row.byTarget[tid];
      if (!comp) {
        byTarget[tid] = null;
        continue;
      }
      const pIdx = pIndexBySlot.get(`${rIdx}:${tid}`);
      byTarget[tid] =
        pIdx !== undefined
          ? {
              ...comp,
              fdrQ: bh.adjustedQ[pIdx],
              fdrRejected: bh.rejected[pIdx],
            }
          : {
              ...comp,
              fdrQ: null,
              fdrRejected: false,
            };
    }
    return {
      event: row.event,
      available: row.available,
      byTarget,
    };
  });

  return {
    rows,
    testsCount: bh.m,
    fdrQ: bh.q,
    fdrSignificantCount: bh.rejectedCount,
    fdrThreshold: bh.threshold,
  };
}
