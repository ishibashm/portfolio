import { addDays, diffDays } from "../anomalyRules";
import { cleanSortedPoints } from "../chart/timeframe";
import type { DatePoint } from "../correlation";
import { MIN_FAN_SAMPLE, type FanBand, type FanBandPoint } from "../hero/fan";
import { quantileSorted } from "../hero/stats";

export const MIN_GARCH_FIT_SAMPLE = 50;
export const MIN_GARCH_FAN_SAMPLE = 500;
export const MAX_GARCH_PERSISTENCE = 0.999;
export const DEFAULT_COVERAGE_MAX_ORIGINS = 120;

const DAY_MS = 86_400_000;
const MIN_VARIANCE_EPS = 1e-18;

// 標準正規分布の 5/25/50/75/95 分位
const Z_05 = -1.6448536269514722;
const Z_25 = -0.6744897501960817;
const Z_75 = 0.6744897501960817;
const Z_95 = 1.6448536269514722;

export interface Garch11Fit {
  readonly omega: number;
  readonly alpha: number;
  readonly beta: number;
  /** 持続性 alpha + beta（常に 1 未満） */
  readonly persistence: number;
  /** 無条件分散（標本分散） */
  readonly uncondVar: number;
  /** 最新観測の次ステップ条件付き分散 sigma^2_{t+1} */
  readonly lastVar: number;
  /** ガウス対数尤度 */
  readonly logLik: number;
  /** 使用したリターン標本数 */
  readonly n: number;
}

export interface GarchFanInput {
  readonly points: readonly DatePoint[];
  readonly kind: "pct" | "diff";
  readonly horizonDays: number;
  readonly todayJst: string;
  readonly lookbackYears?: number;
}

export type FanComparisonState = "larger" | "smaller" | "normal";

export interface FanComparisonResult {
  readonly horizonDays: number;
  readonly ratio: number;
  readonly quantileWidth: number;
  readonly garchWidth: number;
  readonly state: FanComparisonState;
  readonly text: string;
}

export type FanMethod = "quantile" | "garch";

export interface FanCoverageInput {
  readonly points: readonly DatePoint[];
  readonly kind: "pct" | "diff";
  readonly horizonDays: number;
  readonly method: FanMethod;
  readonly lookbackYears?: number;
  readonly step?: number;
  readonly maxOrigins?: number;
  readonly todayJst?: string;
}

export interface FanCoverageResult {
  readonly method: FanMethod;
  readonly horizonDays: number;
  readonly n: number;
  /** 50% 帯に入った割合（0〜1） */
  readonly coverage50: number;
  /** 90% 帯に入った割合（0〜1） */
  readonly coverage90: number;
  /** 50% 帯（p75 - p25）の平均幅 */
  readonly avgWidth50: number;
  /** 90% 帯（p95 - p05）の平均幅 */
  readonly avgWidth90: number;
  /** 基準割合（0.5・0.9）との絶対誤差の合計 */
  readonly error: number;
}

export interface PickBetterFanResult {
  readonly winner: FanMethod;
  readonly quantileError: number | null;
  readonly garchError: number | null;
  readonly reason: string;
}

function epochDay(iso: string): number {
  const y = Number(iso.slice(0, 4));
  const m = Number(iso.slice(5, 7));
  const d = Number(iso.slice(8, 10));
  return Math.floor(Date.UTC(y, m - 1, d) / DAY_MS);
}

/**
 * 分散ターゲティング（omega_norm = 1 - alpha - beta）のもとでの
 * 規格化二乗残差 z2 に対する負の対数尤度カーネル（定数項・1/2 係数を除く）。
 */
function garchNegLogLikKernel(
  z2: Float64Array,
  alpha: number,
  beta: number,
): number {
  if (
    !Number.isFinite(alpha) ||
    !Number.isFinite(beta) ||
    alpha < 0 ||
    beta < 0 ||
    alpha + beta >= MAX_GARCH_PERSISTENCE
  ) {
    return Number.POSITIVE_INFINITY;
  }

  const omega = 1 - alpha - beta;
  let s2 = 1;
  let acc = 0;
  for (let i = 0; i < z2.length; i++) {
    if (s2 <= 1e-12 || !Number.isFinite(s2)) {
      return Number.POSITIVE_INFINITY;
    }
    acc += Math.log(s2) + z2[i] / s2;
    s2 = omega + alpha * z2[i] + beta * s2;
  }
  return Number.isFinite(acc) ? acc : Number.POSITIVE_INFINITY;
}

interface SimplexVertex {
  a: number;
  b: number;
  f: number;
}

function nelderMead2d(
  fn: (a: number, b: number) => number,
  startA: number,
  startB: number,
  step = 0.03,
  maxIter = 90,
): { a: number; b: number; f: number; converged: boolean } {
  // 初期単体が実行可能領域内に収まるよう符号を選ぶ
  const da = startA + step + startB < MAX_GARCH_PERSISTENCE ? step : -step;
  const db = startA + startB + step < MAX_GARCH_PERSISTENCE ? step : -step;
  const a1 = Math.max(0, startA + da);
  const b2 = Math.max(0, startB + db);

  const v: SimplexVertex[] = [
    { a: startA, b: startB, f: fn(startA, startB) },
    { a: a1, b: startB, f: fn(a1, startB) },
    { a: startA, b: b2, f: fn(startA, b2) },
  ];

  // 初期頂点のいずれかが領域外なら縮小して内側へ寄せる
  for (let k = 1; k < 3; k++) {
    if (!Number.isFinite(v[k].f)) {
      v[k].a = startA + (v[k].a - startA) * 0.25;
      v[k].b = startB + (v[k].b - startB) * 0.25;
      v[k].f = fn(v[k].a, v[k].b);
    }
  }

  let converged = false;

  for (let iter = 0; iter < maxIter; iter++) {
    v.sort((x, y) => x.f - y.f);

    const fSpan = Math.abs(v[2].f - v[0].f);
    const coordSpan = Math.max(
      Math.abs(v[1].a - v[0].a) + Math.abs(v[1].b - v[0].b),
      Math.abs(v[2].a - v[0].a) + Math.abs(v[2].b - v[0].b),
    );
    if (fSpan < 1e-8 && coordSpan < 1e-6) {
      converged = true;
      break;
    }

    const ca = (v[0].a + v[1].a) * 0.5;
    const cb = (v[0].b + v[1].b) * 0.5;

    // Reflection
    const ra = ca + (ca - v[2].a);
    const rb = cb + (cb - v[2].b);
    const rf = fn(ra, rb);

    if (rf < v[0].f) {
      // Expansion
      const ea = ca + 2 * (ra - ca);
      const eb = cb + 2 * (rb - cb);
      const ef = fn(ea, eb);
      if (ef < rf) {
        v[2] = { a: ea, b: eb, f: ef };
      } else {
        v[2] = { a: ra, b: rb, f: rf };
      }
      continue;
    }

    if (rf < v[1].f) {
      v[2] = { a: ra, b: rb, f: rf };
      continue;
    }

    // Contraction
    const useOutside = rf < v[2].f;
    const ka = useOutside ? ca + 0.5 * (ra - ca) : ca + 0.5 * (v[2].a - ca);
    const kb = useOutside ? cb + 0.5 * (rb - cb) : cb + 0.5 * (v[2].b - cb);
    const kf = fn(ka, kb);

    if (kf < (useOutside ? rf : v[2].f)) {
      v[2] = { a: ka, b: kb, f: kf };
      continue;
    }

    // Shrink
    for (let k = 1; k < 3; k++) {
      const sa = v[0].a + 0.5 * (v[k].a - v[0].a);
      const sb = v[0].b + 0.5 * (v[k].b - v[0].b);
      v[k] = { a: sa, b: sb, f: fn(sa, sb) };
    }
  }

  v.sort((x, y) => x.f - y.f);
  return { a: v[0].a, b: v[0].b, f: v[0].f, converged };
}

const ALPHA_GRID = [0, 0.02, 0.05, 0.1, 0.16, 0.25, 0.38] as const;
const BETA_GRID = [0, 0.2, 0.45, 0.65, 0.78, 0.86, 0.92, 0.96] as const;

/**
 * 分散ターゲティング（omega = (1 - alpha - beta) * uncondVar）＋
 * グリッド探索＋Nelder–Mead による GARCH(1,1) 最尤推定。
 * 標本不足・ほぼ定数・収束不能のときは null を返す。
 */
export function fitGarch11(returns: readonly number[]): Garch11Fit | null {
  const finite: number[] = [];
  for (let i = 0; i < returns.length; i++) {
    const r = returns[i];
    if (Number.isFinite(r)) finite.push(r);
  }
  const n = finite.length;
  if (n < MIN_GARCH_FIT_SAMPLE) return null;

  let sum = 0;
  for (let i = 0; i < n; i++) sum += finite[i];
  const mean = sum / n;

  let varSum = 0;
  for (let i = 0; i < n; i++) {
    const e = finite[i] - mean;
    varSum += e * e;
  }
  const uncondVar = varSum / n;
  if (!Number.isFinite(uncondVar) || uncondVar <= MIN_VARIANCE_EPS) {
    return null;
  }

  // スケール不変にするため分散 1 に規格化した二乗残差を使う
  const z2 = new Float64Array(n);
  const invVar = 1 / uncondVar;
  for (let i = 0; i < n; i++) {
    const e = finite[i] - mean;
    z2[i] = e * e * invVar;
  }

  const obj = (a: number, b: number): number => garchNegLogLikKernel(z2, a, b);

  // 粗グリッド探索で上位 2 候補を取得
  let best1 = { a: 0.05, b: 0.85, f: Number.POSITIVE_INFINITY };
  let best2 = { a: 0, b: 0, f: Number.POSITIVE_INFINITY };

  for (let ai = 0; ai < ALPHA_GRID.length; ai++) {
    const a = ALPHA_GRID[ai];
    for (let bi = 0; bi < BETA_GRID.length; bi++) {
      const b = BETA_GRID[bi];
      if (a + b >= MAX_GARCH_PERSISTENCE - 0.002) continue;
      const f = obj(a, b);
      if (f < best1.f) {
        best2 = best1;
        best1 = { a, b, f };
      } else if (f < best2.f) {
        best2 = { a, b, f };
      }
    }
  }

  if (!Number.isFinite(best1.f)) return null;

  const opt1 = nelderMead2d(obj, best1.a, best1.b);
  let chosen = opt1;

  if (
    Number.isFinite(best2.f) &&
    Math.abs(best2.a - best1.a) + Math.abs(best2.b - best1.b) > 0.05
  ) {
    const opt2 = nelderMead2d(obj, best2.a, best2.b);
    if (opt2.f < chosen.f) {
      chosen = opt2;
    }
  }

  if (
    !Number.isFinite(chosen.f) ||
    chosen.a < 0 ||
    chosen.b < 0 ||
    chosen.a + chosen.b >= 1
  ) {
    return null;
  }

  const alpha = chosen.a;
  const beta = chosen.b;
  const persistence = alpha + beta;
  const omegaNorm = 1 - persistence;
  const omega = omegaNorm * uncondVar;
  if (!Number.isFinite(omega) || omega <= 0) return null;

  // 最終ステップの次（t+1）の条件付き分散 sigma^2_{t+1} を計算
  let s2Norm = 1;
  for (let i = 0; i < n; i++) {
    s2Norm = omegaNorm + alpha * z2[i] + beta * s2Norm;
  }
  const lastVar = s2Norm * uncondVar;
  if (!Number.isFinite(lastVar) || lastVar <= 0) return null;

  const logLik =
    -0.5 * (n * (Math.log(2 * Math.PI) + Math.log(uncondVar)) + chosen.f);
  if (!Number.isFinite(logLik)) return null;

  return {
    omega,
    alpha,
    beta,
    persistence,
    uncondVar,
    lastVar,
    logLik,
    n,
  };
}

function extractReturns(
  sorted: readonly DatePoint[],
  startIdx: number,
  endIdxInclusive: number,
  kind: "pct" | "diff",
): number[] {
  const out: number[] = [];
  for (let i = startIdx + 1; i <= endIdxInclusive; i++) {
    const prev = sorted[i - 1].value;
    const curr = sorted[i].value;
    let r: number;
    if (kind === "pct") {
      if (prev === 0) continue;
      r = (curr - prev) / prev;
    } else {
      r = curr - prev;
    }
    if (Number.isFinite(r)) {
      out.push(r);
    }
  }
  return out;
}

function garchCumulativeSd(fit: Garch11Fit, steps: number): number {
  let cumVar = 0;
  let pow = 1;
  const diffVar = fit.lastVar - fit.uncondVar;
  for (let k = 1; k <= steps; k++) {
    const v = fit.uncondVar + pow * diffVar;
    if (v > 0) cumVar += v;
    pow *= fit.persistence;
  }
  return Math.sqrt(Math.max(0, cumVar));
}

/**
 * GARCH(1,1) の条件付き分散の累積から、起点値を中心とした正規分位（5/25/50/75/95）の扇形を作る。
 * 過去の動きの揺れ幅を目安として表すもので、既存 FanBand と同じ形式で返す。
 * リターン標本が 500 未満または推定不可のときは null を返す。
 */
export function garchFan({
  points,
  kind,
  horizonDays,
  todayJst,
  lookbackYears,
}: GarchFanInput): FanBand | null {
  if (!Number.isInteger(horizonDays) || horizonDays < 1) return null;
  if (
    lookbackYears !== undefined &&
    (!Number.isFinite(lookbackYears) || lookbackYears <= 0)
  ) {
    return null;
  }

  let sorted = cleanSortedPoints(points).filter((p) => p.date <= todayJst);
  if (lookbackYears !== undefined) {
    const cutoff = addDays(todayJst, -Math.ceil(lookbackYears * 365.25));
    sorted = sorted.filter((p) => p.date >= cutoff);
  }
  if (sorted.length <= MIN_GARCH_FAN_SAMPLE) return null;

  const anchor = sorted[sorted.length - 1];
  if (kind === "pct" && anchor.value === 0) return null;

  const returns = extractReturns(sorted, 0, sorted.length - 1, kind);
  if (returns.length < MIN_GARCH_FAN_SAMPLE) return null;

  const fit = fitGarch11(returns);
  if (!fit) return null;

  const gapDays = Math.max(0, diffDays(anchor.date, todayJst));
  const apply = (delta: number): number =>
    kind === "pct" ? anchor.value * (1 + delta) : anchor.value + delta;

  const diffVar = fit.lastVar - fit.uncondVar;
  let cumVar = 0;
  let pow = 1;
  for (let k = 1; k <= gapDays; k++) {
    const v = fit.uncondVar + pow * diffVar;
    if (v > 0) cumVar += v;
    pow *= fit.persistence;
  }

  const bandPoints: FanBandPoint[] = [];
  for (let h = 1; h <= horizonDays; h++) {
    const v = fit.uncondVar + pow * diffVar;
    if (v > 0) cumVar += v;
    pow *= fit.persistence;
    const sd = Math.sqrt(Math.max(0, cumVar));
    bandPoints.push({
      date: addDays(todayJst, h),
      horizonDays: h,
      p05: apply(Z_05 * sd),
      p25: apply(Z_25 * sd),
      p50: apply(0),
      p75: apply(Z_75 * sd),
      p95: apply(Z_95 * sd),
    });
  }

  return {
    kind,
    anchorDate: anchor.date,
    anchorValue: anchor.value,
    gapDays,
    n: fit.n,
    points: bandPoints,
  };
}

/**
 * 経験分位の扇形と GARCH(1,1) の扇形について、同じ horizon の 90% 幅（p95 - p05）の比を求める。
 * - 比 >= 1.2: 「いまは普段より揺れが大きい（◯倍）」
 * - 比 <= 0.8: 「いまは普段より揺れが小さい」
 * - その他: 「普段並み」
 */
export function compareFans(
  quantileFan: FanBand | null,
  garchFanBand: FanBand | null,
  horizonDays?: number,
): FanComparisonResult | null {
  if (
    !quantileFan ||
    !garchFanBand ||
    quantileFan.points.length === 0 ||
    garchFanBand.points.length === 0
  ) {
    return null;
  }

  const garchByH = new Map<number, FanBandPoint>();
  for (const pt of garchFanBand.points) {
    garchByH.set(pt.horizonDays, pt);
  }

  let qPt: FanBandPoint | undefined;
  let gPt: FanBandPoint | undefined;

  if (horizonDays !== undefined) {
    qPt = quantileFan.points.find((p) => p.horizonDays === horizonDays);
    gPt = garchByH.get(horizonDays);
  } else {
    // 共通する最大の horizonDays を比較対象にする
    for (let i = quantileFan.points.length - 1; i >= 0; i--) {
      const cand = quantileFan.points[i];
      const match = garchByH.get(cand.horizonDays);
      if (match) {
        qPt = cand;
        gPt = match;
        break;
      }
    }
  }

  if (!qPt || !gPt) return null;

  const quantileWidth = Math.abs(qPt.p95 - qPt.p05);
  const garchWidth = Math.abs(gPt.p95 - gPt.p05);
  if (
    !Number.isFinite(quantileWidth) ||
    !Number.isFinite(garchWidth) ||
    quantileWidth <= 0
  ) {
    return null;
  }

  const ratio = garchWidth / quantileWidth;
  if (!Number.isFinite(ratio)) return null;

  let state: FanComparisonState;
  let text: string;
  if (ratio >= 1.2) {
    state = "larger";
    text = `いまは普段より揺れが大きい（${ratio.toFixed(1)}倍）`;
  } else if (ratio <= 0.8) {
    state = "smaller";
    text = "いまは普段より揺れが小さい";
  } else {
    state = "normal";
    text = "普段並み";
  }

  return {
    horizonDays: qPt.horizonDays,
    ratio,
    quantileWidth,
    garchWidth,
    state,
    text,
  };
}

interface SingleOriginBand {
  readonly p05: number;
  readonly p25: number;
  readonly p75: number;
  readonly p95: number;
}

/**
 * 起点 idx 時点までのデータ sorted[firstInWindow..idx] だけから、
 * horizonDays 先の経験分位帯（buildFanBand と同定義）を求める。未来のデータは一切参照しない。
 */
function quantileBandAtOrigin(
  sorted: readonly DatePoint[],
  days: readonly number[],
  firstInWindow: number,
  originIdx: number,
  kind: "pct" | "diff",
  horizonDays: number,
): SingleOriginBand | null {
  const anchorVal = sorted[originIdx].value;
  if (kind === "pct" && anchorVal === 0) return null;

  const anchorDay = days[originIdx];
  const deltas: number[] = [];
  let j = firstInWindow;

  for (let i = firstInWindow; i <= originIdx; i++) {
    const targetDay = days[i] + horizonDays;
    if (targetDay > anchorDay) break;

    if (j < i) j = i;
    while (j + 1 <= originIdx && days[j + 1] <= targetDay) {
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

  if (deltas.length < MIN_FAN_SAMPLE) return null;
  deltas.sort((a, b) => a - b);

  const apply = (q: number): number =>
    kind === "pct" ? anchorVal * (1 + q) : anchorVal + q;

  return {
    p05: apply(quantileSorted(deltas, 0.05)),
    p25: apply(quantileSorted(deltas, 0.25)),
    p75: apply(quantileSorted(deltas, 0.75)),
    p95: apply(quantileSorted(deltas, 0.95)),
  };
}

/**
 * 起点 idx 時点までのデータ sorted[firstInWindow..idx] だけから、
 * horizonDays 先の GARCH(1,1) 帯を求める。未来のデータは一切参照しない。
 */
function garchBandAtOrigin(
  sorted: readonly DatePoint[],
  firstInWindow: number,
  originIdx: number,
  kind: "pct" | "diff",
  horizonDays: number,
): SingleOriginBand | null {
  const anchorVal = sorted[originIdx].value;
  if (kind === "pct" && anchorVal === 0) return null;

  const returns = extractReturns(sorted, firstInWindow, originIdx, kind);
  if (returns.length < MIN_GARCH_FAN_SAMPLE) return null;

  const fit = fitGarch11(returns);
  if (!fit) return null;

  const sd = garchCumulativeSd(fit, horizonDays);
  const apply = (delta: number): number =>
    kind === "pct" ? anchorVal * (1 + delta) : anchorVal + delta;

  return {
    p05: apply(Z_05 * sd),
    p25: apply(Z_25 * sd),
    p75: apply(Z_75 * sd),
    p95: apply(Z_95 * sd),
  };
}

/**
 * 過去の各起点（step 日おき・最大 maxOrigins 件に間引き）で、
 * その起点までの過去データだけから扇形を作り、実際の horizonDays 後の値が
 * 50% 帯・90% 帯に入った割合（カバレッジ）と平均帯幅を算出する。
 * 各起点の帯の計算には未来のデータを一切使わない。
 */
export function fanCoverage({
  points,
  kind,
  horizonDays,
  method,
  lookbackYears = 5,
  step = 5,
  maxOrigins = DEFAULT_COVERAGE_MAX_ORIGINS,
  todayJst,
}: FanCoverageInput): FanCoverageResult | null {
  if (
    !Number.isInteger(horizonDays) ||
    horizonDays < 1 ||
    !Number.isFinite(lookbackYears) ||
    lookbackYears <= 0 ||
    !Number.isInteger(step) ||
    step < 1 ||
    !Number.isInteger(maxOrigins) ||
    maxOrigins < 1
  ) {
    return null;
  }

  let sorted = cleanSortedPoints(points);
  if (todayJst !== undefined) {
    sorted = sorted.filter((p) => p.date <= todayJst);
  }
  const minHistory = method === "garch" ? MIN_GARCH_FAN_SAMPLE : MIN_FAN_SAMPLE;
  if (sorted.length <= minHistory + 1) return null;

  const days = sorted.map((p) => epochDay(p.date));
  const lastDay = days[days.length - 1];
  const lookbackDays = Math.ceil(lookbackYears * 365.25);

  // 起点候補を列挙（各起点で horizonDays 先の実績日が系列内に存在するもの）
  const candidateOrigins: number[] = [];
  for (let i = minHistory; i < sorted.length - 1; i += step) {
    if (days[i] + horizonDays > lastDay) break;
    candidateOrigins.push(i);
  }
  if (candidateOrigins.length === 0) return null;

  // 計算量を抑えるため最大 maxOrigins 件に等間隔で間引く
  let selectedOrigins: number[];
  if (candidateOrigins.length <= maxOrigins) {
    selectedOrigins = candidateOrigins;
  } else if (maxOrigins === 1) {
    selectedOrigins = [candidateOrigins[candidateOrigins.length - 1]];
  } else {
    selectedOrigins = [];
    const span = candidateOrigins.length - 1;
    for (let k = 0; k < maxOrigins; k++) {
      const pos = Math.floor((k * span) / (maxOrigins - 1));
      selectedOrigins.push(candidateOrigins[pos]);
    }
  }

  let hits50 = 0;
  let hits90 = 0;
  let sumWidth50 = 0;
  let sumWidth90 = 0;
  let evaluated = 0;
  let firstInWindow = 0;
  let targetPtr = 0;

  for (let idxPos = 0; idxPos < selectedOrigins.length; idxPos++) {
    const originIdx = selectedOrigins[idxPos];
    const originDay = days[originIdx];
    const windowFromDay = originDay - lookbackDays;

    while (firstInWindow < originIdx && days[firstInWindow] < windowFromDay) {
      firstInWindow += 1;
    }

    const band =
      method === "garch"
        ? garchBandAtOrigin(sorted, firstInWindow, originIdx, kind, horizonDays)
        : quantileBandAtOrigin(
            sorted,
            days,
            firstInWindow,
            originIdx,
            kind,
            horizonDays,
          );
    if (!band) continue;

    // 実績値：originDay + horizonDays 以下で最新の観測（originIdx より後）
    const targetDay = originDay + horizonDays;
    if (targetPtr < originIdx) targetPtr = originIdx;
    while (targetPtr + 1 < sorted.length && days[targetPtr + 1] <= targetDay) {
      targetPtr += 1;
    }
    if (targetPtr <= originIdx) continue;

    const actual = sorted[targetPtr].value;
    const lo50 = Math.min(band.p25, band.p75);
    const hi50 = Math.max(band.p25, band.p75);
    const lo90 = Math.min(band.p05, band.p95);
    const hi90 = Math.max(band.p05, band.p95);

    if (actual >= lo50 && actual <= hi50) hits50 += 1;
    if (actual >= lo90 && actual <= hi90) hits90 += 1;
    sumWidth50 += hi50 - lo50;
    sumWidth90 += hi90 - lo90;
    evaluated += 1;
  }

  if (evaluated === 0) return null;

  const coverage50 = hits50 / evaluated;
  const coverage90 = hits90 / evaluated;
  const avgWidth50 = sumWidth50 / evaluated;
  const avgWidth90 = sumWidth90 / evaluated;
  const error = Math.abs(coverage50 - 0.5) + Math.abs(coverage90 - 0.9);

  return {
    method,
    horizonDays,
    n: evaluated,
    coverage50,
    coverage90,
    avgWidth50,
    avgWidth90,
    error,
  };
}

/**
 * 過去検証のカバレッジ結果から、基準の割合（50%・90%）との差の絶対値の合計が
 * 小さい方を「良い方」として選ぶ。
 */
export function pickBetterFan(
  quantileCov: FanCoverageResult | null,
  garchCov: FanCoverageResult | null,
): PickBetterFanResult | null {
  if (!quantileCov && !garchCov) return null;

  const qErr = quantileCov
    ? Math.abs(quantileCov.coverage50 - 0.5) +
      Math.abs(quantileCov.coverage90 - 0.9)
    : null;
  const gErr = garchCov
    ? Math.abs(garchCov.coverage50 - 0.5) + Math.abs(garchCov.coverage90 - 0.9)
    : null;

  if (qErr !== null && gErr === null) {
    return {
      winner: "quantile",
      quantileError: qErr,
      garchError: null,
      reason: "過去の動きの検証結果がある経験分位の帯を目安に採用",
    };
  }
  if (qErr === null && gErr !== null) {
    return {
      winner: "garch",
      quantileError: null,
      garchError: gErr,
      reason: "過去の動きの検証結果がある GARCH 帯を目安に採用",
    };
  }

  const winner: FanMethod = gErr! < qErr! ? "garch" : "quantile";
  const reason =
    winner === "garch"
      ? "過去の動きの検証で GARCH 帯の割合が 50%・90% の目安により近い"
      : "過去の動きの検証で経験分位の帯の割合が 50%・90% の目安により近い";

  return {
    winner,
    quantileError: qErr,
    garchError: gErr,
    reason,
  };
}
