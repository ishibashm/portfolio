import { addDays, diffDays } from "../anomalyRules";
import type { DatePoint } from "../correlation";
import { computePercentileRank } from "../decisionSources";
import { MIN_PERCENTILE_SAMPLE } from "../decisionStats";
import { RANGES } from "../timeline";

export type AnchorKind =
  | "usdjpy"
  | "us10y"
  | "jp10y"
  | "cot-jpy"
  | "watcher"
  | "cpi-car"
  | "housing";

export interface BuildAnchorInput {
  readonly points: readonly DatePoint[];
  readonly todayJst: string;
  readonly kind: AnchorKind;
}

export interface AnchorResult {
  readonly oneYearAgo: DatePoint | null;
  readonly current: DatePoint | null;
  readonly changePct: number | null;
  readonly rangePos: number | null;
  readonly percentile: number | null;
  readonly word: string;
}

const FIVE_YEAR_DAYS = RANGES["5y"].days;
const THREE_YEAR_MIN_DAYS = 365 * 3;
const DAILY_GAP_DAYS = 10;
const COARSE_GAP_DAYS = 45;

interface AnchorKindMeta {
  readonly frequency: "daily" | "weekly" | "monthly";
  readonly unit: string;
  readonly digits: number;
  readonly signed: boolean;
}

const ANCHOR_META: Record<AnchorKind, AnchorKindMeta> = {
  usdjpy: { frequency: "daily", unit: "円", digits: 1, signed: false },
  us10y: { frequency: "daily", unit: "%", digits: 2, signed: false },
  jp10y: { frequency: "daily", unit: "%", digits: 2, signed: false },
  "cot-jpy": { frequency: "weekly", unit: "%", digits: 1, signed: true },
  watcher: { frequency: "monthly", unit: "", digits: 1, signed: false },
  "cpi-car": { frequency: "monthly", unit: "%", digits: 1, signed: true },
  housing: { frequency: "monthly", unit: "%", digits: 1, signed: true },
};

function shiftIsoYears(iso: string, deltaYears: number): string {
  const y = Number(iso.slice(0, 4)) + deltaYears;
  const m = iso.slice(5, 7);
  const d = iso.slice(8, 10);
  if (m === "02" && d === "29") {
    const isLeap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
    if (!isLeap) return `${String(y).padStart(4, "0")}-02-28`;
  }
  return `${String(y).padStart(4, "0")}-${m}-${d}`;
}

function cleanPointsUpTo(
  points: readonly DatePoint[],
  todayJst: string,
): DatePoint[] {
  const byDate = new Map<string, number>();
  for (const p of points) {
    if (!Number.isFinite(p.value)) continue;
    if (p.date > todayJst) continue;
    byDate.set(p.date, p.value);
  }
  return Array.from(byDate.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, value]) => ({ date, value }));
}

function formatAnchorValue(value: number, kind: AnchorKind): string {
  const meta = ANCHOR_META[kind];
  const rounded = Number(value.toFixed(meta.digits));
  const absText = Math.abs(rounded).toFixed(meta.digits);
  if (meta.signed) {
    if (rounded > 0) return `+${absText}${meta.unit}`;
    if (rounded < 0) return `−${absText}${meta.unit}`;
    return `${absText}${meta.unit}`;
  }
  if (rounded < 0) return `−${absText}${meta.unit}`;
  return `${absText}${meta.unit}`;
}

function formatRangePosPhrase(rangePos: number): string {
  if (rangePos >= 0.65) {
    const fromTop = Math.round((1 - rangePos) * 100);
    return fromTop <= 0 ? "5年の幅の上端" : `5年の幅の上から${fromTop}%`;
  }
  if (rangePos <= 0.35) {
    const fromBottom = Math.round(rangePos * 100);
    return fromBottom <= 0 ? "5年の幅の下端" : `5年の幅の下から${fromBottom}%`;
  }
  return "5年の幅の中ほど";
}

/**
 * 「直近の値に引きずられる（アンカリング）」を和らげるための基準点（1年前と5年の幅での位置）を算出する。
 * - 1年前の値：最新観測日のちょうど1年前以前で最も近い観測（日次は10日以内、週次・月次は45日以内）。
 * - 5年の幅での位置と分位：5年窓の実測期間が3年未満（または標本10件未満）なら null（「例が少ない」）。
 */
export function buildAnchor(input: BuildAnchorInput): AnchorResult {
  const sorted = cleanPointsUpTo(input.points, input.todayJst);
  if (sorted.length === 0) {
    return {
      oneYearAgo: null,
      current: null,
      changePct: null,
      rangePos: null,
      percentile: null,
      word: "取得できませんでした",
    };
  }

  const current = sorted[sorted.length - 1];
  const meta = ANCHOR_META[input.kind];
  const maxGapDays =
    meta.frequency === "daily" ? DAILY_GAP_DAYS : COARSE_GAP_DAYS;

  const target1y = shiftIsoYears(current.date, -1);
  let candidate: DatePoint | null = null;
  for (let i = sorted.length - 1; i >= 0; i--) {
    if (sorted[i].date <= target1y) {
      candidate = sorted[i];
      break;
    }
  }

  const oneYearAgo =
    candidate && diffDays(candidate.date, target1y) <= maxGapDays
      ? candidate
      : null;

  const changePct =
    oneYearAgo !== null && oneYearAgo.value > 0
      ? ((current.value - oneYearAgo.value) / oneYearAgo.value) * 100
      : null;

  const from5y = addDays(current.date, -FIVE_YEAR_DAYS);
  const windowPoints = sorted.filter(
    (p) => p.date >= from5y && p.date <= current.date,
  );
  const spanDays =
    windowPoints.length >= 2
      ? diffDays(
          windowPoints[0].date,
          windowPoints[windowPoints.length - 1].date,
        )
      : 0;

  let rangePos: number | null = null;
  let percentile: number | null = null;

  if (
    spanDays >= THREE_YEAR_MIN_DAYS &&
    windowPoints.length >= MIN_PERCENTILE_SAMPLE
  ) {
    const values = windowPoints.map((p) => p.value);
    let minVal = values[0];
    let maxVal = values[0];
    for (let i = 1; i < values.length; i++) {
      if (values[i] < minVal) minVal = values[i];
      if (values[i] > maxVal) maxVal = values[i];
    }
    if (maxVal === minVal) {
      rangePos = 0.5;
    } else {
      rangePos = Math.max(
        0,
        Math.min(1, (current.value - minVal) / (maxVal - minVal)),
      );
    }
    percentile = computePercentileRank(values, current.value);
  }

  const oneYearPart = oneYearAgo
    ? `1年前 ${formatAnchorValue(oneYearAgo.value, input.kind)}`
    : "1年前 取得できません";
  const rangePart =
    rangePos !== null ? formatRangePosPhrase(rangePos) : "例が少ない";

  return {
    oneYearAgo,
    current,
    changePct,
    rangePos,
    percentile,
    word: `${oneYearPart}／${rangePart}`,
  };
}
