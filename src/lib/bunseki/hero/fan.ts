import { addDays, diffDays } from "../anomalyRules";
import type { DatePoint } from "../correlation";
import { quantileSorted } from "./stats";

export const MIN_FAN_SAMPLE = 200;

export interface BuildFanBandInput {
  readonly points: readonly DatePoint[];
  readonly kind: "pct" | "diff";
  readonly horizonDays: number;
  readonly lookbackYears?: number;
  readonly todayJst: string;
}

export interface FanBandPoint {
  readonly date: string;
  readonly horizonDays: number;
  readonly p05: number;
  readonly p25: number;
  readonly p50: number;
  readonly p75: number;
  readonly p95: number;
}

export interface FanBand {
  readonly kind: "pct" | "diff";
  readonly anchorDate: string;
  readonly anchorValue: number;
  readonly gapDays: number;
  readonly n: number;
  readonly points: readonly FanBandPoint[];
}

const DAY_MS = 86_400_000;

function epochDay(iso: string): number {
  const y = Number(iso.slice(0, 4));
  const m = Number(iso.slice(5, 7));
  const d = Number(iso.slice(8, 10));
  return Math.floor(Date.UTC(y, m - 1, d) / DAY_MS);
}

/**
 * 過去の同じ経過日数（暦日）での変化の経験分布から、未来側の扇形の帯（5/25/50/75/95分位）を作る。
 * 予測線ではなく、過去5年ほどの動きの幅を起点値に当てはめたもの。
 * 標本数 n が 200 未満なら null を返す。
 */
export function buildFanBand({
  points,
  kind,
  horizonDays,
  lookbackYears = 5,
  todayJst,
}: BuildFanBandInput): FanBand | null {
  if (!Number.isInteger(horizonDays) || horizonDays < 1) return null;
  if (!Number.isFinite(lookbackYears) || lookbackYears <= 0) return null;

  const byDate = new Map<string, number>();
  for (const p of points) {
    if (p.date > todayJst || !Number.isFinite(p.value)) continue;
    byDate.set(p.date, p.value);
  }
  const sorted: DatePoint[] = Array.from(byDate.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, value]) => ({ date, value }));

  if (sorted.length === 0) return null;

  const anchor = sorted[sorted.length - 1];
  if (kind === "pct" && anchor.value === 0) return null;

  const gapDays = Math.max(0, diffDays(anchor.date, todayJst));
  const lookbackDays = Math.ceil(lookbackYears * 365.25);
  const todayDay = epochDay(todayJst);
  const windowFromDay = todayDay - lookbackDays;

  const days = sorted.map((p) => epochDay(p.date));
  const anchorDay = days[days.length - 1];

  let firstInWindow = 0;
  while (firstInWindow < days.length && days[firstInWindow] < windowFromDay) {
    firstInWindow += 1;
  }
  if (firstInWindow >= days.length) return null;

  const bandPoints: FanBandPoint[] = [];
  let minSampleCount = Number.POSITIVE_INFINITY;

  const apply = (q: number): number =>
    kind === "pct" ? anchor.value * (1 + q) : anchor.value + q;

  for (let h = 1; h <= horizonDays; h++) {
    const effectiveH = h + gapDays;
    const deltas: number[] = [];
    let j = firstInWindow;

    for (let i = firstInWindow; i < sorted.length; i++) {
      const targetDay = days[i] + effectiveH;
      if (targetDay > anchorDay) break;

      if (j < i) j = i;
      while (j + 1 < sorted.length && days[j + 1] <= targetDay) {
        j += 1;
      }

      const v0 = sorted[i].value;
      const v1 = sorted[j].value;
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

    if (deltas.length < MIN_FAN_SAMPLE) {
      return null;
    }

    if (deltas.length < minSampleCount) {
      minSampleCount = deltas.length;
    }

    deltas.sort((a, b) => a - b);
    bandPoints.push({
      date: addDays(todayJst, h),
      horizonDays: h,
      p05: apply(quantileSorted(deltas, 0.05)),
      p25: apply(quantileSorted(deltas, 0.25)),
      p50: apply(quantileSorted(deltas, 0.5)),
      p75: apply(quantileSorted(deltas, 0.75)),
      p95: apply(quantileSorted(deltas, 0.95)),
    });
  }

  return {
    kind,
    anchorDate: anchor.date,
    anchorValue: anchor.value,
    gapDays,
    n: Number.isFinite(minSampleCount) ? minSampleCount : 0,
    points: bandPoints,
  };
}
