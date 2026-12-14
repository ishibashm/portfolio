import { cleanSortedPoints } from "../chart/timeframe";
import type { DatePoint } from "../correlation";
import { buildFanBand, type FanBand } from "../hero/fan";
import { clipToWindow, rangeWindow } from "../timeline";
import {
  changePointDates,
  detectOnWeekly,
  type ChangePointDate,
} from "./changepoint";
import {
  compareFans,
  fanCoverage,
  garchFan,
  pickBetterFan,
  type FanComparisonResult,
  type FanCoverageResult,
  type FanMethod,
  type PickBetterFanResult,
} from "./garch";
import { stlDecompose, type StlResult } from "./stl";

export const FAN_EVAL_HORIZON_DAYS = 30;
export const FAN_EVAL_MAX_ORIGINS = 60;
export const STL_TREND_DIFF_MONTHS = 6;

export type StlTrendDirection = "上向き" | "横ばい" | "下向き";

export interface StlMonthlyProfileItem {
  readonly month: number;
  readonly value: number;
}

export interface FanEvaluationResult {
  readonly evalHorizonDays: number;
  readonly quantileCov: FanCoverageResult | null;
  readonly garchCov: FanCoverageResult | null;
  readonly picked: PickBetterFanResult | null;
  readonly winner: FanMethod;
  readonly comparison: FanComparisonResult | null;
}

export interface SelectedDailyFanResult {
  readonly fan: FanBand | null;
  readonly method: FanMethod;
  readonly evaluation: FanEvaluationResult;
  readonly comparison: FanComparisonResult | null;
}

const MAX_CACHE_ENTRIES = 200;

const changePointCache = new Map<string, readonly ChangePointDate[]>();
const stlCache = new Map<string, StlResult | null>();
const fanEvalCache = new Map<string, FanEvaluationResult>();
const garchFanCache = new Map<string, FanBand | null>();
const selectedFanCache = new Map<string, SelectedDailyFanResult>();

function putBounded<V>(cache: Map<string, V>, token: string, value: V): void {
  if (cache.size >= MAX_CACHE_ENTRIES) {
    cache.clear();
  }
  cache.set(token, value);
}

function seriesSignature(points: readonly DatePoint[]): string {
  const n = points.length;
  if (n === 0) return "0";
  const first = points[0];
  const last = points[n - 1];
  return `${n}|${first.date}|${last.date}|${last.value.toFixed(6)}`;
}

/**
 * テスト用のメモ化キャッシュ初期化。
 */
export function __resetAdvancedMemoForTests(): void {
  changePointCache.clear();
  stlCache.clear();
  fanEvalCache.clear();
  garchFanCache.clear();
  selectedFanCache.clear();
}

/**
 * 過去5年分のデータから変化点を検出する（同じ最終日付・系列ならメモ化結果を返す）。
 * 日次は週平均ダウンサンプル（detectOnWeekly）、週次・月次はそのまま PELT 検出を行う。
 */
export function memoizedChangePoints(params: {
  readonly id: string;
  readonly points: readonly DatePoint[];
  readonly frequency: "daily" | "weekly" | "monthly";
  readonly todayJst: string;
}): readonly ChangePointDate[] {
  const { id, points, frequency, todayJst } = params;
  const sorted = cleanSortedPoints(points).filter((p) => p.date <= todayJst);
  if (sorted.length === 0) return [];

  const win5y = rangeWindow("5y", todayJst);
  const clipped = clipToWindow(sorted, win5y.from, todayJst);
  if (clipped.length === 0) return [];

  const token = `${id}|${frequency}|${seriesSignature(clipped)}`;
  const cached = changePointCache.get(token);
  if (cached !== undefined) return cached;

  const detected =
    frequency === "daily" ? detectOnWeekly(clipped) : changePointDates(clipped);
  putBounded(changePointCache, token, detected);
  return detected;
}

/**
 * 月次系列の STL 分解（周期12か月）をメモ化して返す。
 * 24か月未満または欠測月がある場合は null。
 */
export function memoizedStl(params: {
  readonly id: string;
  readonly points: readonly DatePoint[];
  readonly todayJst: string;
}): StlResult | null {
  const { id, points, todayJst } = params;
  const sorted = cleanSortedPoints(points).filter((p) => p.date <= todayJst);
  if (sorted.length === 0) return null;

  const token = `${id}|${seriesSignature(sorted)}`;
  if (stlCache.has(token)) {
    return stlCache.get(token) ?? null;
  }

  const res = stlDecompose(sorted, { period: 12 });
  putBounded(stlCache, token, res);
  return res;
}

/**
 * STL の傾向成分の直近6か月の差から向き（上向き／横ばい／下向き）を判定する。
 */
export function stlTrendDirection(stl: StlResult): StlTrendDirection {
  const n = stl.trend.length;
  if (n < 2) return "横ばい";

  const prevIdx = Math.max(0, n - 1 - STL_TREND_DIFF_MONTHS);
  const diff = stl.trend[n - 1].value - stl.trend[prevIdx].value;

  let sum = 0;
  const rawValues = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    const v =
      stl.trend[i].value + stl.seasonal[i].value + stl.remainder[i].value;
    rawValues[i] = v;
    sum += v;
  }
  const mean = sum / n;
  let sq = 0;
  for (let i = 0; i < n; i++) {
    const d = rawValues[i] - mean;
    sq += d * d;
  }
  const sd = Math.sqrt(sq / n);
  if (!Number.isFinite(sd) || sd <= 1e-12) return "横ばい";

  const threshold = 0.15 * sd;
  if (diff > threshold) return "上向き";
  if (diff < -threshold) return "下向き";
  return "横ばい";
}

/**
 * STL の季節成分を 1月〜12月 ごとの平均値にまとめる。
 */
export function stlMonthlyProfile(stl: StlResult): StlMonthlyProfileItem[] {
  const sums = new Array<number>(12).fill(0);
  const counts = new Array<number>(12).fill(0);
  for (const pt of stl.seasonal) {
    const m = Number(pt.date.slice(5, 7));
    if (!Number.isInteger(m) || m < 1 || m > 12) continue;
    sums[m - 1] += pt.value;
    counts[m - 1] += 1;
  }
  return Array.from({ length: 12 }, (_, idx) => ({
    month: idx + 1,
    value: counts[idx] > 0 ? sums[idx] / counts[idx] : 0,
  }));
}

/**
 * 過去5年データで経験分位と GARCH(1,1) の扇形カバレッジを比較し、
 * 良い方の方式といまの揺れの比をメモ化して返す。
 */
export function memoizedFanEvaluation(params: {
  readonly id: string;
  readonly points: readonly DatePoint[];
  readonly kind: "pct" | "diff";
  readonly todayJst: string;
  readonly evalHorizonDays?: number;
}): FanEvaluationResult {
  const {
    id,
    points,
    kind,
    todayJst,
    evalHorizonDays = FAN_EVAL_HORIZON_DAYS,
  } = params;
  const sorted = cleanSortedPoints(points).filter((p) => p.date <= todayJst);
  if (sorted.length === 0) {
    return {
      evalHorizonDays,
      quantileCov: null,
      garchCov: null,
      picked: null,
      winner: "quantile",
      comparison: null,
    };
  }

  const win5y = rangeWindow("5y", todayJst);
  const clipped5y = clipToWindow(sorted, win5y.from, todayJst);
  const evalPoints = clipped5y.length > 0 ? clipped5y : sorted;

  const token = `${id}|${kind}|${evalHorizonDays}|${todayJst}|${seriesSignature(evalPoints)}`;
  const cached = fanEvalCache.get(token);
  if (cached !== undefined) return cached;

  const quantileCov = fanCoverage({
    points: evalPoints,
    kind,
    horizonDays: evalHorizonDays,
    method: "quantile",
    lookbackYears: 5,
    step: 5,
    maxOrigins: FAN_EVAL_MAX_ORIGINS,
    todayJst,
  });

  const garchCov = fanCoverage({
    points: evalPoints,
    kind,
    horizonDays: evalHorizonDays,
    method: "garch",
    lookbackYears: 5,
    step: 5,
    maxOrigins: FAN_EVAL_MAX_ORIGINS,
    todayJst,
  });

  const picked = pickBetterFan(quantileCov, garchCov);
  const winner: FanMethod = picked?.winner ?? "quantile";

  const qFanEval = buildFanBand({
    points: evalPoints,
    kind,
    horizonDays: evalHorizonDays,
    lookbackYears: 5,
    todayJst,
  });
  const gFanEval = garchFan({
    points: evalPoints,
    kind,
    horizonDays: evalHorizonDays,
    lookbackYears: 5,
    todayJst,
  });
  const comparison = compareFans(qFanEval, gFanEval, evalHorizonDays);

  const result: FanEvaluationResult = {
    evalHorizonDays,
    quantileCov,
    garchCov,
    picked,
    winner,
    comparison,
  };
  putBounded(fanEvalCache, token, result);
  return result;
}

/**
 * 日足の市場系列（ドル円・米10年・日10年）向けに、
 * 経験分位と GARCH(1,1) のうち過去検証のカバレッジ誤差が小さい方の扇形を返す。
 */
export function selectDailyFan(params: {
  readonly id: string;
  readonly points: readonly DatePoint[];
  readonly kind: "pct" | "diff";
  readonly horizonDays: number;
  readonly todayJst: string;
}): SelectedDailyFanResult {
  const { id, points, kind, horizonDays, todayJst } = params;
  const sorted = cleanSortedPoints(points).filter((p) => p.date <= todayJst);

  /*
    2026-12-14。この関数の中で GARCH の扇形だけが覚えられていて、
    経験分位の扇形（buildFanBand）は**毎回計算し直していた**。実測で
    1 回 11.7ms、系列の数だけ掛かる。鍵（gToken）は既にあるので、
    結果そのものを同じ鍵で覚えておく。中は sorted と鍵の材料だけで
    決まるので、同じ鍵なら同じ答えになる。
  */
  const selectedToken = `${id}|${kind}|${horizonDays}|${todayJst}|${seriesSignature(sorted)}`;
  const selectedCached = selectedFanCache.get(selectedToken);
  if (selectedCached !== undefined) return selectedCached;

  const evaluation = memoizedFanEvaluation({
    id,
    points: sorted,
    kind,
    todayJst,
  });

  const quantileFan = buildFanBand({
    points: sorted,
    kind,
    horizonDays,
    lookbackYears: 5,
    todayJst,
  });

  const gToken = `${id}|${kind}|${horizonDays}|${todayJst}|${seriesSignature(sorted)}`;
  let garchFanBand: FanBand | null;
  if (garchFanCache.has(gToken)) {
    garchFanBand = garchFanCache.get(gToken) ?? null;
  } else {
    garchFanBand = garchFan({
      points: sorted,
      kind,
      horizonDays,
      lookbackYears: 5,
      todayJst,
    });
    putBounded(garchFanCache, gToken, garchFanBand);
  }

  let fan: FanBand | null;
  let method: FanMethod;
  if (evaluation.winner === "garch" && garchFanBand) {
    fan = garchFanBand;
    method = "garch";
  } else if (quantileFan) {
    fan = quantileFan;
    method = "quantile";
  } else if (garchFanBand) {
    fan = garchFanBand;
    method = "garch";
  } else {
    fan = null;
    method = evaluation.winner;
  }

  const comparison =
    evaluation.comparison ?? compareFans(quantileFan, garchFanBand);

  const selected: SelectedDailyFanResult = {
    fan,
    method,
    evaluation,
    comparison,
  };
  putBounded(selectedFanCache, selectedToken, selected);
  return selected;
}
