import { addDays } from "../anomalyRules";
import type { DatePoint } from "../correlation";
import { quantileSorted } from "../hero/stats";
import { bollinger, DEFAULT_MA_PERIODS, rsi, smaPair } from "./indicators";
import { addBars, cleanSortedPoints, type Tf } from "./timeframe";

export type BacktestShapeId =
  | "maCrossUp"
  | "maCrossDown"
  | "bbUpperOut"
  | "bbLowerOut"
  | "rsiHigh"
  | "rsiLow";

export const BACKTEST_SHAPE_ORDER: readonly BacktestShapeId[] = [
  "maCrossUp",
  "maCrossDown",
  "bbUpperOut",
  "bbLowerOut",
  "rsiHigh",
  "rsiLow",
];

export const BACKTEST_SHAPE_LABEL: Readonly<Record<BacktestShapeId, string>> = {
  maCrossUp: "移動平均が上向きに切替",
  maCrossDown: "移動平均が下向きに切替",
  bbUpperOut: "普段の幅の上の外",
  bbLowerOut: "普段の幅の下の外",
  rsiHigh: "上に偏り（RSI 70以上）",
  rsiLow: "下に偏り（RSI 30以下）",
};

export const MIN_BACKTEST_SAMPLE = 20;

export const BACKTEST_NOTE =
  "過去の値動きの説明で、将来を示すものではありません。";

export interface BacktestShapesInput {
  readonly closes: readonly DatePoint[];
  readonly tf: Tf;
  readonly kind: "pct" | "diff";
  readonly horizonBars?: number;
  readonly lookbackYears?: number;
}

export interface BacktestShapeResult {
  readonly shape: BacktestShapeId;
  readonly label: string;
  readonly n: number;
  readonly upRatio: number | null;
  readonly median: number | null;
  readonly p25: number | null;
  readonly p75: number | null;
  readonly ok: boolean;
  readonly text: string;
}

function formatSigned(value: number, digits: number, suffix: string): string {
  const rounded = Number(value.toFixed(digits));
  const absText = Math.abs(rounded).toFixed(digits);
  if (rounded > 0) return `+${absText}${suffix}`;
  if (rounded < 0) return `−${absText}${suffix}`;
  return `${absText}${suffix}`;
}

function lookbackCutoffDate(latestDate: string, lookbackYears: number): string {
  if (Number.isInteger(lookbackYears)) {
    return addBars(latestDate, "y", -lookbackYears);
  }
  return addDays(latestDate, -Math.ceil(lookbackYears * 365.25));
}

function emptyShapeResult(shape: BacktestShapeId, n = 0): BacktestShapeResult {
  return {
    shape,
    label: BACKTEST_SHAPE_LABEL[shape],
    n,
    upRatio: null,
    median: null,
    p25: null,
    p75: null,
    ok: false,
    text: "例が少ない",
  };
}

/**
 * 指定した 6 つの形について、エピソードの最初の足だけを 1 件として数え、
 * 過去 lookbackYears 年の horizonBars 本後の変化の集計（n・上昇割合・四分位）を返す。
 * 標本数 n が 20 未満の形は ok: false、文言「例が少ない」とする。
 */
export function backtestShapes({
  closes,
  tf,
  kind,
  horizonBars = 20,
  lookbackYears = 5,
}: BacktestShapesInput): BacktestShapeResult[] {
  if (
    !Number.isInteger(horizonBars) ||
    horizonBars < 1 ||
    !Number.isFinite(lookbackYears) ||
    lookbackYears <= 0
  ) {
    return BACKTEST_SHAPE_ORDER.map((shape) => emptyShapeResult(shape, 0));
  }

  const sorted = cleanSortedPoints(closes);
  if (sorted.length <= horizonBars) {
    return BACKTEST_SHAPE_ORDER.map((shape) => emptyShapeResult(shape, 0));
  }

  const { short, long } = DEFAULT_MA_PERIODS[tf];
  const pair = smaPair(sorted, short, long);
  const bb = bollinger(sorted, 20, 2);
  const rsiSeries = rsi(sorted, 14);

  const episodes: Record<BacktestShapeId, number[]> = {
    maCrossUp: [],
    maCrossDown: [],
    bbUpperOut: [],
    bbLowerOut: [],
    rsiHigh: [],
    rsiLow: [],
  };

  let prevMaSign: -1 | 0 | 1 = 0;
  let prevBbUpper = false;
  let prevBbLower = false;
  let prevRsiHigh = false;
  let prevRsiLow = false;

  for (let i = 0; i < sorted.length; i++) {
    const s = pair[i].short;
    const l = pair[i].long;
    if (s !== null && l !== null) {
      const diff = s - l;
      if (diff > 0) {
        if (prevMaSign === -1) {
          episodes.maCrossUp.push(i);
        }
        prevMaSign = 1;
      } else if (diff < 0) {
        if (prevMaSign === 1) {
          episodes.maCrossDown.push(i);
        }
        prevMaSign = -1;
      }
    }

    const bbPt = bb[i];
    const isBbUpper = bbPt.upper !== null && bbPt.close > bbPt.upper;
    if (isBbUpper && !prevBbUpper) {
      episodes.bbUpperOut.push(i);
    }
    prevBbUpper = isBbUpper;

    const isBbLower = bbPt.lower !== null && bbPt.close < bbPt.lower;
    if (isBbLower && !prevBbLower) {
      episodes.bbLowerOut.push(i);
    }
    prevBbLower = isBbLower;

    const rVal = rsiSeries[i].value;
    const isRsiHigh = rVal !== null && rVal >= 70;
    if (isRsiHigh && !prevRsiHigh) {
      episodes.rsiHigh.push(i);
    }
    prevRsiHigh = isRsiHigh;

    const isRsiLow = rVal !== null && rVal <= 30;
    if (isRsiLow && !prevRsiLow) {
      episodes.rsiLow.push(i);
    }
    prevRsiLow = isRsiLow;
  }

  const latestDate = sorted[sorted.length - 1].date;
  const cutoff = lookbackCutoffDate(latestDate, lookbackYears);

  return BACKTEST_SHAPE_ORDER.map((shape) => {
    const changes: number[] = [];
    for (const idx of episodes[shape]) {
      if (sorted[idx].date < cutoff) continue;
      const targetIdx = idx + horizonBars;
      if (targetIdx >= sorted.length) continue;

      const v0 = sorted[idx].value;
      const v1 = sorted[targetIdx].value;
      let change: number;
      if (kind === "pct") {
        if (v0 === 0) continue;
        change = v1 / v0 - 1;
      } else {
        change = v1 - v0;
      }
      if (Number.isFinite(change)) {
        changes.push(change);
      }
    }

    const n = changes.length;
    if (n < MIN_BACKTEST_SAMPLE) {
      return emptyShapeResult(shape, n);
    }

    let upCount = 0;
    for (const c of changes) {
      if (c > 0) upCount += 1;
    }
    const upRatio = upCount / n;

    changes.sort((a, b) => a - b);
    const p25 = quantileSorted(changes, 0.25);
    const median = quantileSorted(changes, 0.5);
    const p75 = quantileSorted(changes, 0.75);

    const upPct = Math.round(upRatio * 100);
    const medText =
      kind === "pct"
        ? formatSigned(median * 100, 1, "%")
        : formatSigned(median, 2, "");
    const text = `過去${lookbackYears}年でこの形が出た後${horizonBars}本の変化：n=${n}、上昇の割合 ${upPct}%、中央値 ${medText}`;

    return {
      shape,
      label: BACKTEST_SHAPE_LABEL[shape],
      n,
      upRatio,
      median,
      p25,
      p75,
      ok: true,
      text,
    };
  });
}
