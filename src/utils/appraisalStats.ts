import { cellIdFor } from "@/utils/yieldStats";
import {
  MIN_COMPS,
  type Appraisal,
  type SubjectProperty,
  COMP_TIERS,
} from "@/utils/appraisal";

// 全国で細かく分けると JSON が大きくなるため、面積帯は近接帯をまとめる。
export const APPRAISAL_AREA_BANDS = [
  0,
  30,
  50,
  70,
  100,
  150,
  Infinity,
] as const;
// 1.04 では全国 JSON が 2.3 MB になるため、サイズを抑える 1.08 刻みを使う（最大約±4%）。
export const APPRAISAL_BIN_BASE = 1.08;
export const APPRAISAL_BIN_MIN = 10_000;

export interface AppraisalStats {
  source: string;
  period: {
    fromYear: number;
    fromQuarter: number;
    toYear: number;
    toQuarter: number;
  };
  createdAt: string;
  count: number;
  bin: { min: number; base: number; maxIndex: number };
  areaBands: string[];
  ageBandYears: number;
  rows: [string, number, number, number, number, number, [number, number][]][];
}

export interface StatsAppraisal extends Appraisal {
  lowSample: boolean;
}

export function binIndex(
  value: number,
  min = APPRAISAL_BIN_MIN,
  base = APPRAISAL_BIN_BASE,
) {
  return Math.max(0, Math.floor(Math.log(value / min) / Math.log(base)));
}

/**
 * Estimate a percentile from a price histogram. Values within each bin are
 * assumed uniform in log space and interpolated continuously.
 */
export function histogramPercentile(
  hist: Map<number, number>,
  n: number,
  p: number,
  min = APPRAISAL_BIN_MIN,
  base = APPRAISAL_BIN_BASE,
) {
  const target = p * (n - 1);
  let cumulative = 0;
  for (const [index, count] of [...hist].sort((a, b) => a[0] - b[0])) {
    if (target < cumulative + count) {
      const fraction = Math.max(
        0,
        Math.min(1, (target - cumulative + 0.5) / count),
      );
      return min * base ** (index + fraction);
    }
    cumulative += count;
  }
  return min * base ** ([...hist.keys()].sort((a, b) => a - b).at(-1) ?? 0);
}

export function candidatesNearby(
  subject: Pick<SubjectProperty, "lat" | "lon">,
  stats: AppraisalStats,
) {
  const [gy, gx] = cellIdFor(subject.lat, subject.lon).split(":").map(Number);
  return stats.rows.reduce((sum, row) => {
    const [y, x] = row[0].split(":").map(Number);
    return Math.abs(y - gy) <= 1 && Math.abs(x - gx) <= 1 ? sum + row[3] : sum;
  }, 0);
}

export function periodLabel(period: AppraisalStats["period"]) {
  return `${period.fromYear} 年第${period.fromQuarter}四半期〜${period.toYear} 年第${period.toQuarter}四半期`;
}

/** Estimate the share below a value using uniform density in each log-price bin. */
export function histogramRatioBelow(
  hist: Map<number, number>,
  value: number,
  min = APPRAISAL_BIN_MIN,
  base = APPRAISAL_BIN_BASE,
) {
  let below = 0;
  for (const [bin, count] of hist) {
    const low = min * base ** bin;
    const high = low * base;
    if (high <= value) below += count;
    else if (low < value)
      below +=
        count *
        Math.max(0, Math.min(1, Math.log(value / low) / Math.log(base)));
  }
  const n = [...hist.values()].reduce((sum, count) => sum + count, 0);
  return n ? below / n : 0;
}

function aggregate(rows: AppraisalStats["rows"]) {
  const hist = new Map<number, number>();
  let n = 0;
  let from = Infinity;
  let to = -Infinity;
  for (const row of rows) {
    n += row[3];
    from = Math.min(from, row[4]);
    to = Math.max(to, row[5]);
    for (const [b, c] of row[6]) hist.set(b, (hist.get(b) ?? 0) + c);
  }
  return { n, from, to, hist };
}

function withinArea(
  index: number,
  subject: SubjectProperty,
  tolerance: number,
) {
  if (!Number.isFinite(tolerance)) return true;
  const low = subject.areaSqm * (1 - tolerance);
  const high = subject.areaSqm * (1 + tolerance);
  const bandLow = APPRAISAL_AREA_BANDS[index];
  const bandHigh = APPRAISAL_AREA_BANDS[index + 1];
  // 集計帯の代表値で元の連続条件を近似する（その範囲は tierLabel に記載）。
  const midpoint = Number.isFinite(bandHigh)
    ? (bandLow + bandHigh) / 2
    : bandLow + 25;
  return midpoint >= low && midpoint <= high;
}

function rangeLabel(indices: number[], bands: readonly number[]) {
  if (!indices.length) return "面積条件なし";
  const lo = bands[Math.min(...indices)];
  const hi = bands[Math.max(...indices) + 1];
  return Number.isFinite(hi) ? `${lo}〜${hi}㎡` : `${lo}㎡〜`;
}

export function appraiseFromStats(
  subject: SubjectProperty,
  stats: AppraisalStats,
): StatsAppraisal | null {
  if (!(subject.areaSqm > 0)) return null;
  const [gy, gx] = cellIdFor(subject.lat, subject.lon).split(":").map(Number);
  for (const tier of COMP_TIERS) {
    const selectedAreas = stats.areaBands
      .map((_, i) => i)
      .filter((i) => withinArea(i, subject, tier.areaTolerance));
    const selectedAges = new Set<number>();
    if (
      !Number.isFinite(tier.builtYearTolerance) ||
      subject.builtYear === null
    ) {
      for (const row of stats.rows) selectedAges.add(row[1]);
    } else {
      // 築年不明帯も、年が分からない比較対象を除外しない既存方針に合わせて含める。
      selectedAges.add(-1);
      const lo = Math.floor((subject.builtYear - tier.builtYearTolerance) / 5);
      const hi = Math.floor((subject.builtYear + tier.builtYearTolerance) / 5);
      for (let age = lo; age <= hi; age++) selectedAges.add(age);
    }
    const rows = stats.rows.filter((r) => {
      const [y, x] = r[0].split(":").map(Number);
      return (
        Math.abs(y - gy) <= tier.cellRadius &&
        Math.abs(x - gx) <= tier.cellRadius &&
        selectedAges.has(r[1]) &&
        selectedAreas.includes(r[2])
      );
    });
    const data = aggregate(rows);
    if (data.n < MIN_COMPS) continue;
    const p25 = histogramPercentile(
      data.hist,
      data.n,
      0.25,
      stats.bin.min,
      stats.bin.base,
    );
    const median = histogramPercentile(
      data.hist,
      data.n,
      0.5,
      stats.bin.min,
      stats.bin.base,
    );
    const p75 = histogramPercentile(
      data.hist,
      data.n,
      0.75,
      stats.bin.min,
      stats.bin.base,
    );
    let asking: Appraisal["asking"] = null;
    if (subject.askingPrice && subject.askingPrice > 0) {
      const perSqm = subject.askingPrice / subject.areaSqm;
      asking = {
        price: subject.askingPrice,
        perSqm,
        ratioBelow: histogramRatioBelow(
          data.hist,
          perSqm,
          stats.bin.min,
          stats.bin.base,
        ),
        gapFromMedian: perSqm / median - 1,
      };
    }
    const ageLabel =
      subject.builtYear === null || !Number.isFinite(tier.builtYearTolerance)
        ? "築年不問"
        : `${Math.floor((subject.builtYear - tier.builtYearTolerance) / 5) * 5}〜${Math.floor((subject.builtYear + tier.builtYearTolerance) / 5) * 5 + 4}年築（不明含む）`;
    const cellLabel = tier.cellRadius ? "周辺 3×3 区画" : "同じ区画";
    return {
      n: data.n,
      tierLabel: `${cellLabel}・${ageLabel}・${rangeLabel(selectedAreas, APPRAISAL_AREA_BANDS)}`,
      perSqm: { p25, median, p75 },
      price: {
        low: p25 * subject.areaSqm,
        mid: median * subject.areaSqm,
        high: p75 * subject.areaSqm,
      },
      asking,
      tradeYears: { from: data.from, to: data.to },
      lowSample: data.n < 20,
    };
  }
  return null;
}
