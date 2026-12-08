import type { DatePoint } from "./correlation";

export const MIN_PERCENTILE_SAMPLE = 10;

export interface PercentileResult {
  /** 標本分布内でのパーセンタイル位置（0〜100、同値は中央順位） */
  readonly percentile: number;
  /** 標本件数（10以上） */
  readonly n: number;
}

export interface RollingChangeStats {
  readonly latestDate: string;
  readonly baseDate: string;
  readonly windowObs: number;
  readonly kind: "pct" | "diff";
  /** 直近 windowObs 観測の変化（pct は %、diff は水準差） */
  readonly latestChange: number;
  /** 直近変化の大きさ（絶対値） */
  readonly latestAbsChange: number;
  /** 絶対値の分布内でのパーセンタイル（0〜100、大きいほど変化が大きい） */
  readonly absPercentile: number;
  /** 大きさの上位何%か（0〜100、小さいほど珍しい大きさ） */
  readonly topPercent: number;
  /** 比較対象のローリング窓の件数 */
  readonly n: number;
}

const DAY_MS = 86_400_000;
const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function parseJstDateUtcMs(dateJst: string): number {
  const m = ISO_DATE_RE.exec(dateJst);
  if (!m) {
    throw new Error(`Invalid JST date (expected YYYY-MM-DD): ${dateJst}`);
  }
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  // JST はサマータイムがないため、暦日どうしの差は UTC の同年月日の差と一致する
  return Date.UTC(year, month - 1, day);
}

/**
 * 2つの JST 暦日（YYYY-MM-DD）の差（dateJst - todayJst）を日数で返す。
 * 未来なら正、当日なら 0、過去なら負。
 */
export function daysUntil(todayJst: string, dateJst: string): number {
  const startMs = parseJstDateUtcMs(todayJst);
  const targetMs = parseJstDateUtcMs(dateJst);
  return Math.round((targetMs - startMs) / DAY_MS);
}

/**
 * 標本分布内でのパーセンタイル位置（0〜100%）と件数 n を返す（同値は中央順位）。
 * 有限な標本が 10 件未満なら null を返す。
 */
export function percentileOf(
  value: number,
  sample: readonly number[],
): PercentileResult | null {
  if (!Number.isFinite(value)) return null;
  const finite: number[] = [];
  for (const v of sample) {
    if (Number.isFinite(v)) finite.push(v);
  }
  if (finite.length < MIN_PERCENTILE_SAMPLE) return null;

  let below = 0;
  let equal = 0;
  for (const v of finite) {
    if (v < value) below += 1;
    else if (v === value) equal += 1;
  }
  const percentile = ((below + 0.5 * equal) / finite.length) * 100;
  return { percentile, n: finite.length };
}

/**
 * 直近 windowObs 観測の変化と、過去の全ローリング窓の変化の分布から、
 * 直近変化の大きさ（絶対値）が上位何%に当たるかと件数 n を返す。
 */
export function rollingChangeStats(
  levels: readonly DatePoint[],
  windowObs: number,
  kind: "pct" | "diff",
): RollingChangeStats | null {
  if (!Number.isInteger(windowObs) || windowObs < 1) return null;

  const sorted = levels
    .filter((p) => Number.isFinite(p.value))
    .sort((a, b) => a.date.localeCompare(b.date));

  if (sorted.length <= windowObs) return null;

  const changes: {
    baseDate: string;
    date: string;
    change: number;
    absChange: number;
    idx: number;
  }[] = [];

  for (let i = windowObs; i < sorted.length; i++) {
    const prev = sorted[i - windowObs];
    const curr = sorted[i];
    let change: number;
    if (kind === "pct") {
      if (prev.value === 0) continue;
      change = ((curr.value - prev.value) / prev.value) * 100;
    } else {
      change = curr.value - prev.value;
    }
    if (!Number.isFinite(change)) continue;
    changes.push({
      baseDate: prev.date,
      date: curr.date,
      change,
      absChange: Math.abs(change),
      idx: i,
    });
  }

  if (changes.length < MIN_PERCENTILE_SAMPLE) return null;

  const latest = changes[changes.length - 1];
  if (latest.idx !== sorted.length - 1) return null;

  const absSample = changes.map((c) => c.absChange);
  const rank = percentileOf(latest.absChange, absSample);
  if (!rank) return null;

  const topPercent = Math.max(0, Math.min(100, 100 - rank.percentile));
  return {
    latestDate: latest.date,
    baseDate: latest.baseDate,
    windowObs,
    kind,
    latestChange: latest.change,
    latestAbsChange: latest.absChange,
    absPercentile: rank.percentile,
    topPercent,
    n: rank.n,
  };
}
