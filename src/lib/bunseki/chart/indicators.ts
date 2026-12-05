import type { DatePoint } from "../correlation";
import { percentileOf } from "../decisionStats";
import { cleanSortedPoints, type Tf, unitLabel } from "./timeframe";

export { unitLabel };

export type MaDirection = "上向き" | "横ばい" | "下向き";

export interface MaPeriods {
  readonly short: number;
  readonly long: number;
}

export const DEFAULT_MA_PERIODS: Readonly<Record<Tf, MaPeriods>> = {
  d: { short: 5, long: 20 },
  w: { short: 5, long: 20 },
  m: { short: 3, long: 12 },
  y: { short: 3, long: 12 },
};

export interface SmaPairPoint {
  readonly date: string;
  readonly close: number;
  readonly short: number | null;
  readonly long: number | null;
}

export interface MaCross {
  readonly kind: "up" | "down";
  readonly barsAgo: number;
}

export interface MaRegime {
  readonly direction: MaDirection;
  readonly lastCross: MaCross | null;
  readonly text: string;
}

export interface BollingerPoint {
  readonly date: string;
  readonly close: number;
  readonly mid: number | null;
  readonly upper: number | null;
  readonly lower: number | null;
  readonly sd: number | null;
  readonly percentB: number | null;
}

export type BbStateKind = "上の外" | "内" | "下の外";

export interface BbState {
  readonly state: BbStateKind;
  readonly text: string;
  readonly close: number;
  readonly mid: number;
  readonly upper: number;
  readonly lower: number;
  readonly percentB: number | null;
}

export interface RsiPoint {
  readonly date: string;
  readonly value: number | null;
}

export type RsiWord = "上に偏っている" | "下に偏っている" | "偏りなし";

export interface LatestRsi {
  readonly value: number;
  readonly word: RsiWord;
}

export interface KeyLevelsOptions {
  readonly window?: number;
  readonly tolerancePct?: number;
  readonly top?: number;
  readonly minTouches?: number;
  readonly kind?: "pct" | "diff";
}

export type KeyLevelKind = "山" | "谷" | "山と谷";

export interface KeyLevel {
  readonly level: number;
  readonly touches: number;
  readonly kind: KeyLevelKind;
}

export const KEY_LEVELS_LABEL = "過去によく止まった水準";

export type MtfDirectionInput =
  | MaDirection
  | { readonly direction: MaDirection }
  | null
  | undefined;

export interface MtfAlignmentInput {
  readonly daily?: MtfDirectionInput;
  readonly weekly?: MtfDirectionInput;
  readonly monthly?: MtfDirectionInput;
}

export type MtfAlignmentState = "aligned-up" | "aligned-down" | "mixed";

export interface MtfAlignmentResult {
  readonly state: MtfAlignmentState;
  readonly text: string;
  readonly usedTfs: readonly ("d" | "w" | "m")[];
}

export type IndicatorShortWord =
  | "上向きに切替"
  | "下向きに切替"
  | "帯の上の外"
  | "帯の下の外"
  | "上に偏り"
  | "下に偏り";

export interface IndicatorSummary {
  readonly tf: Tf;
  readonly regime: MaRegime | null;
  readonly bb: BbState | null;
  readonly rsi: LatestRsi | null;
  readonly levels: readonly KeyLevel[];
  readonly shortWord: IndicatorShortWord | null;
}

const MA_SLOPE_LOOKBACK = 5;
const MA_FLAT_PERCENTILE = 30;
const RECENT_CROSS_BARS = 5;

function currentBarLabel(tf: Tf): string {
  switch (tf) {
    case "d":
      return "当日";
    case "w":
      return "今週";
    case "m":
      return "今月";
    case "y":
      return "今年";
  }
}

/**
 * 単純移動平均（n 本）。先頭 n-1 点および非有限値を含む窓は null。
 */
export function sma(values: readonly number[], n: number): (number | null)[] {
  const len = values.length;
  if (!Number.isInteger(n) || n < 1) {
    return new Array<number | null>(len).fill(null);
  }
  const out = new Array<number | null>(len).fill(null);
  if (len < n) return out;

  let sum = 0;
  let invalidInWindow = 0;

  for (let i = 0; i < len; i++) {
    const cur = values[i];
    if (Number.isFinite(cur)) {
      sum += cur;
    } else {
      invalidInWindow += 1;
    }

    if (i >= n) {
      const old = values[i - n];
      if (Number.isFinite(old)) {
        sum -= old;
      } else {
        invalidInWindow -= 1;
      }
    }

    if (i >= n - 1 && invalidInWindow === 0) {
      out[i] = sum / n;
    }
  }
  return out;
}

/**
 * 短期・長期の単純移動平均ペアを日付順に返す。既定は 5 本・20 本。
 */
export function smaPair(
  closes: readonly DatePoint[],
  short = 5,
  long = 20,
): SmaPairPoint[] {
  const sorted = cleanSortedPoints(closes);
  if (sorted.length === 0) return [];
  const vals = sorted.map((p) => p.value);
  const shortArr = sma(vals, short);
  const longArr = sma(vals, long);

  return sorted.map((p, i) => ({
    date: p.date,
    close: p.value,
    short: shortArr[i],
    long: longArr[i],
  }));
}

/**
 * 短期・長期の移動平均の位置関係と長期の傾きから現在の局面を判定する。
 * 長期の直近5本の傾きの絶対値が、同系列の過去の長期の傾き分布の下位30%以内なら「横ばい」。
 */
export function maRegime(
  closes: readonly DatePoint[],
  short?: number,
  long?: number,
  tf: Tf = "d",
): MaRegime | null {
  const defaults = DEFAULT_MA_PERIODS[tf];
  const shortN = short ?? defaults.short;
  const longN = long ?? defaults.long;
  if (
    !Number.isInteger(shortN) ||
    !Number.isInteger(longN) ||
    shortN < 1 ||
    longN < 1
  ) {
    return null;
  }

  const pair = smaPair(closes, shortN, longN);
  if (pair.length === 0) return null;

  const lastIdx = pair.length - 1;
  const latest = pair[lastIdx];
  if (latest.short === null || latest.long === null) return null;

  let prevSign: -1 | 0 | 1 = 0;
  let lastCrossIdx = -1;
  let lastCrossKind: "up" | "down" | null = null;

  for (let i = 0; i < pair.length; i++) {
    const s = pair[i].short;
    const l = pair[i].long;
    if (s === null || l === null) continue;
    const diff = s - l;
    if (diff > 0) {
      if (prevSign === -1) {
        lastCrossIdx = i;
        lastCrossKind = "up";
      }
      prevSign = 1;
    } else if (diff < 0) {
      if (prevSign === 1) {
        lastCrossIdx = i;
        lastCrossKind = "down";
      }
      prevSign = -1;
    }
  }

  const lastCross: MaCross | null =
    lastCrossKind !== null && lastCrossIdx >= 0
      ? { kind: lastCrossKind, barsAgo: lastIdx - lastCrossIdx }
      : null;

  // 長期移動平均の直近 5 本の傾き分布
  const absSlopes: number[] = [];
  let latestSlope: number | null = null;
  for (let i = MA_SLOPE_LOOKBACK; i < pair.length; i++) {
    const curL = pair[i].long;
    const prevL = pair[i - MA_SLOPE_LOOKBACK].long;
    if (curL === null || prevL === null) continue;
    const slope = curL - prevL;
    if (!Number.isFinite(slope)) continue;
    absSlopes.push(Math.abs(slope));
    if (i === lastIdx) {
      latestSlope = slope;
    }
  }

  let isFlat = latest.short === latest.long;
  if (!isFlat && latestSlope !== null) {
    if (latestSlope === 0) {
      isFlat = true;
    } else {
      const pct = percentileOf(Math.abs(latestSlope), absSlopes);
      if (pct !== null && pct.percentile <= MA_FLAT_PERCENTILE) {
        isFlat = true;
      }
    }
  }

  let direction: MaDirection;
  if (isFlat) {
    direction = "横ばい";
  } else if (latest.short > latest.long) {
    direction = "上向き";
  } else {
    direction = "下向き";
  }

  let text: string;
  if (lastCross !== null && lastCross.barsAgo <= RECENT_CROSS_BARS) {
    const dirWord = lastCross.kind === "up" ? "上向き" : "下向き";
    const agoWord =
      lastCross.barsAgo === 0
        ? currentBarLabel(tf)
        : `${lastCross.barsAgo}${unitLabel(tf)}前`;
    text = `局面が${dirWord}に切り替わった（${agoWord}）`;
  } else if (direction === "上向き") {
    text = "上向きが続いている";
  } else if (direction === "下向き") {
    text = "下向きが続いている";
  } else {
    text = "横ばい";
  }

  return {
    direction,
    lastCross,
    text,
  };
}

/**
 * ボリンジャーバンド（母標準偏差、既定 n=20, k=2）。
 */
export function bollinger(
  closes: readonly DatePoint[],
  n = 20,
  k = 2,
): BollingerPoint[] {
  const sorted = cleanSortedPoints(closes);
  if (sorted.length === 0) return [];
  if (!Number.isInteger(n) || n < 1 || !Number.isFinite(k) || k < 0) {
    return sorted.map((p) => ({
      date: p.date,
      close: p.value,
      mid: null,
      upper: null,
      lower: null,
      sd: null,
      percentB: null,
    }));
  }

  const out: BollingerPoint[] = [];
  for (let i = 0; i < sorted.length; i++) {
    const close = sorted[i].value;
    if (i < n - 1) {
      out.push({
        date: sorted[i].date,
        close,
        mid: null,
        upper: null,
        lower: null,
        sd: null,
        percentB: null,
      });
      continue;
    }

    let sum = 0;
    for (let j = i - n + 1; j <= i; j++) {
      sum += sorted[j].value;
    }
    const mid = sum / n;

    let sq = 0;
    for (let j = i - n + 1; j <= i; j++) {
      const d = sorted[j].value - mid;
      sq += d * d;
    }
    const sd = Math.sqrt(sq / n);
    const upper = mid + k * sd;
    const lower = mid - k * sd;
    const width = upper - lower;
    const percentB = width > 0 ? (close - lower) / width : null;

    out.push({
      date: sorted[i].date,
      close,
      mid,
      upper,
      lower,
      sd,
      percentB,
    });
  }

  return out;
}

/**
 * 最新足が普段の幅（ボリンジャーバンド）の「上の外／内／下の外」のどこにあるかを返す。
 */
export function bbState(
  closes: readonly DatePoint[],
  n = 20,
  k = 2,
): BbState | null {
  const series = bollinger(closes, n, k);
  if (series.length === 0) return null;
  const last = series[series.length - 1];
  if (last.mid === null || last.upper === null || last.lower === null) {
    return null;
  }

  let state: BbStateKind;
  let text: string;
  if (last.close > last.upper) {
    state = "上の外";
    text = "普段の幅の上の外";
  } else if (last.close < last.lower) {
    state = "下の外";
    text = "普段の幅の下の外";
  } else {
    state = "内";
    text = "普段の幅の内";
  }

  return {
    state,
    text,
    close: last.close,
    mid: last.mid,
    upper: last.upper,
    lower: last.lower,
    percentB: last.percentB,
  };
}

function clampRsi(v: number): number {
  return Math.max(0, Math.min(100, v));
}

function rsiFromAvgs(avgGain: number, avgLoss: number): number {
  if (avgGain === 0 && avgLoss === 0) return 50;
  if (avgLoss === 0) return 100;
  if (avgGain === 0) return 0;
  const rs = avgGain / avgLoss;
  return clampRsi(100 - 100 / (1 + rs));
}

/**
 * Wilder 平滑による RSI（既定 n=14）。値は 0〜100 に収まる。
 * 先頭 n 点は変化の標本数が足りないため null。
 */
export function rsi(closes: readonly DatePoint[], n = 14): RsiPoint[] {
  const sorted = cleanSortedPoints(closes);
  if (sorted.length === 0) return [];
  if (!Number.isInteger(n) || n < 1) {
    return sorted.map((p) => ({ date: p.date, value: null }));
  }

  const out: RsiPoint[] = sorted.map((p) => ({ date: p.date, value: null }));
  if (sorted.length <= n) return out;

  let gainSum = 0;
  let lossSum = 0;
  for (let i = 1; i <= n; i++) {
    const diff = sorted[i].value - sorted[i - 1].value;
    if (diff > 0) gainSum += diff;
    else if (diff < 0) lossSum += -diff;
  }

  let avgGain = gainSum / n;
  let avgLoss = lossSum / n;
  out[n] = { date: sorted[n].date, value: rsiFromAvgs(avgGain, avgLoss) };

  for (let i = n + 1; i < sorted.length; i++) {
    const diff = sorted[i].value - sorted[i - 1].value;
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? -diff : 0;
    avgGain = (avgGain * (n - 1) + gain) / n;
    avgLoss = (avgLoss * (n - 1) + loss) / n;
    out[i] = { date: sorted[i].date, value: rsiFromAvgs(avgGain, avgLoss) };
  }

  return out;
}

/**
 * RSI の水準を言葉で表す（≥70「上に偏っている」、≤30「下に偏っている」、他「偏りなし」）。
 */
export function rsiWord(value: number): RsiWord {
  if (!Number.isFinite(value)) return "偏りなし";
  if (value >= 70) return "上に偏っている";
  if (value <= 30) return "下に偏っている";
  return "偏りなし";
}

interface SwingPoint {
  readonly value: number;
  readonly kind: "high" | "low";
  readonly idx: number;
}

/**
 * スイング高値・安値（前後 window 本との比較）を抽出し、許容幅でクラスタリングして
 * 過去によく止まった水準を上位 top 件返す。
 */
export function keyLevels(
  closes: readonly DatePoint[],
  options: KeyLevelsOptions = {},
): KeyLevel[] {
  const window = options.window ?? 5;
  const tolerancePct = options.tolerancePct ?? 1.0;
  const top = options.top ?? 2;
  const minTouches = options.minTouches ?? 2;
  const kind = options.kind ?? "pct";

  if (
    !Number.isInteger(window) ||
    window < 1 ||
    !Number.isFinite(tolerancePct) ||
    tolerancePct < 0 ||
    !Number.isInteger(top) ||
    top < 1 ||
    !Number.isInteger(minTouches) ||
    minTouches < 1
  ) {
    return [];
  }

  const sorted = cleanSortedPoints(closes);
  if (sorted.length < window * 2 + 1) return [];

  let minVal = Number.POSITIVE_INFINITY;
  let maxVal = Number.NEGATIVE_INFINITY;
  for (const p of sorted) {
    if (p.value < minVal) minVal = p.value;
    if (p.value > maxVal) maxVal = p.value;
  }
  const currentVal = sorted[sorted.length - 1].value;
  const valueRange = maxVal - minVal;

  const base =
    kind === "diff" || currentVal === 0 ? valueRange : Math.abs(currentVal);
  const tolerance = base * (tolerancePct / 100);

  const swings: SwingPoint[] = [];
  for (let i = window; i < sorted.length - window; i++) {
    const v = sorted[i].value;

    let isHigh = true;
    let strictlyHigherOnRight = false;
    for (let j = i - window; j < i; j++) {
      if (!(v > sorted[j].value)) {
        isHigh = false;
        break;
      }
    }
    if (isHigh) {
      for (let j = i + 1; j <= i + window; j++) {
        if (v < sorted[j].value) {
          isHigh = false;
          break;
        }
        if (v > sorted[j].value) {
          strictlyHigherOnRight = true;
        }
      }
    }
    if (isHigh && strictlyHigherOnRight) {
      swings.push({ value: v, kind: "high", idx: i });
      continue;
    }

    let isLow = true;
    let strictlyLowerOnRight = false;
    for (let j = i - window; j < i; j++) {
      if (!(v < sorted[j].value)) {
        isLow = false;
        break;
      }
    }
    if (isLow) {
      for (let j = i + 1; j <= i + window; j++) {
        if (v > sorted[j].value) {
          isLow = false;
          break;
        }
        if (v < sorted[j].value) {
          strictlyLowerOnRight = true;
        }
      }
    }
    if (isLow && strictlyLowerOnRight) {
      swings.push({ value: v, kind: "low", idx: i });
    }
  }

  if (swings.length === 0) return [];

  const byValue = [...swings].sort((a, b) => a.value - b.value);

  interface Cluster {
    sum: number;
    count: number;
    hasHigh: boolean;
    hasLow: boolean;
  }

  const clusters: Cluster[] = [];
  for (const pt of byValue) {
    const last = clusters[clusters.length - 1];
    if (last && pt.value - last.sum / last.count <= tolerance) {
      last.sum += pt.value;
      last.count += 1;
      if (pt.kind === "high") last.hasHigh = true;
      else last.hasLow = true;
    } else {
      clusters.push({
        sum: pt.value,
        count: 1,
        hasHigh: pt.kind === "high",
        hasLow: pt.kind === "low",
      });
    }
  }

  const levels: KeyLevel[] = clusters
    .filter((c) => c.count >= minTouches)
    .map((c) => ({
      level: c.sum / c.count,
      touches: c.count,
      kind:
        c.hasHigh && c.hasLow
          ? ("山と谷" as const)
          : c.hasHigh
            ? ("山" as const)
            : ("谷" as const),
    }));

  levels.sort((a, b) => {
    if (b.touches !== a.touches) return b.touches - a.touches;
    const distA = Math.abs(a.level - currentVal);
    const distB = Math.abs(b.level - currentVal);
    if (distA !== distB) return distA - distB;
    return b.level - a.level;
  });

  return levels.slice(0, top);
}

function unwrapDirection(input: MtfDirectionInput): MaDirection | null {
  if (!input) return null;
  if (typeof input === "string") return input;
  return input.direction;
}

/**
 * 日・週・月の移動平均の向きを比較し、複数足の足並みを返す。
 * 比較できる足が 2 つ未満なら null。
 */
export function mtfAlignment({
  daily,
  weekly,
  monthly,
}: MtfAlignmentInput): MtfAlignmentResult | null {
  const entries: { tf: "d" | "w" | "m"; label: string; dir: MaDirection }[] =
    [];

  const d = unwrapDirection(daily);
  if (d) entries.push({ tf: "d", label: "日", dir: d });
  const w = unwrapDirection(weekly);
  if (w) entries.push({ tf: "w", label: "週", dir: w });
  const m = unwrapDirection(monthly);
  if (m) entries.push({ tf: "m", label: "月", dir: m });

  if (entries.length < 2) return null;

  const allUp = entries.every((e) => e.dir === "上向き");
  const allDown = entries.every((e) => e.dir === "下向き");

  let state: MtfAlignmentState;
  let base: string;
  if (allUp) {
    state = "aligned-up";
    base = "足並みがそろって上向き";
  } else if (allDown) {
    state = "aligned-down";
    base = "足並みがそろって下向き";
  } else {
    state = "mixed";
    base = "足によって向きが分かれている";
  }

  const suffix =
    entries.length < 3
      ? `（${entries.map((e) => e.label).join("・")}のみ）`
      : "";

  return {
    state,
    text: `${base}${suffix}`,
    usedTfs: entries.map((e) => e.tf),
  };
}

/**
 * 移動平均・ボリンジャーバンド・RSI・過去によく止まった水準を 1 つにまとめた中立データ。
 */
export function indicatorSummary(
  closes: readonly DatePoint[],
  tf: Tf,
  kind: "pct" | "diff",
): IndicatorSummary {
  const { short, long } = DEFAULT_MA_PERIODS[tf];
  const regime = maRegime(closes, short, long, tf);
  const bb = bbState(closes);

  const rsiSeries = rsi(closes);
  const latestRsiVal =
    rsiSeries.length > 0 ? rsiSeries[rsiSeries.length - 1].value : null;
  const latestRsi: LatestRsi | null =
    latestRsiVal !== null
      ? { value: latestRsiVal, word: rsiWord(latestRsiVal) }
      : null;

  const levels = keyLevels(closes, { kind });

  let shortWord: IndicatorShortWord | null = null;
  if (regime?.lastCross && regime.lastCross.barsAgo <= RECENT_CROSS_BARS) {
    shortWord =
      regime.lastCross.kind === "up" ? "上向きに切替" : "下向きに切替";
  } else if (bb?.state === "上の外") {
    shortWord = "帯の上の外";
  } else if (bb?.state === "下の外") {
    shortWord = "帯の下の外";
  } else if (latestRsi?.word === "上に偏っている") {
    shortWord = "上に偏り";
  } else if (latestRsi?.word === "下に偏っている") {
    shortWord = "下に偏り";
  }

  return {
    tf,
    regime,
    bb,
    rsi: latestRsi,
    levels,
    shortWord,
  };
}
