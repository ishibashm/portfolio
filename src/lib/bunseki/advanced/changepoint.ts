import { aggregateMean, cleanSortedPoints } from "../chart/timeframe";
import type { DatePoint } from "../correlation";

export const CHANGEPOINT_LABEL = "流れが変わった時期";

export const CHANGEPOINT_DEFAULTS = {
  penalty: "bic" as const,
  minSegment: 6,
  maxChangePoints: 8,
  minEffectSd: 0.5,
} as const;

export interface StandardizeResult {
  readonly values: readonly number[];
  readonly mean: number;
  readonly sd: number;
}

export interface ChangePointOptions {
  /** ペナルティ。"bic" は bicPenalty(n, 1)（z 化後の分散 1）、数値ならその値を直接使う */
  readonly penalty?: "bic" | number;
  /** 1 区間の最小点数（既定 6） */
  readonly minSegment?: number;
  /** 返す変化点の最大件数（既定 8） */
  readonly maxChangePoints?: number;
}

export interface ChangePointDateOptions extends ChangePointOptions {
  /** 変化前後の平均差が系列の標準偏差のこの倍率未満なら除外する（既定 0.5） */
  readonly minEffectSd?: number;
}

export type ChangePointDirection = "上" | "下";

export interface ChangePointDate {
  readonly date: string;
  readonly index: number;
  readonly meanBefore: number;
  readonly meanAfter: number;
  readonly direction: ChangePointDirection;
}

/**
 * 系列を平均 0・標準偏差 1 に z 化する。
 * 空配列または定数系列（sd = 0）の場合は 0 配列と sd = 0 を返す。
 */
export function standardize(values: readonly number[]): StandardizeResult {
  const n = values.length;
  if (n === 0) {
    return { values: [], mean: 0, sd: 0 };
  }

  let sum = 0;
  for (let i = 0; i < n; i++) {
    sum += values[i];
  }
  const mean = sum / n;

  let sq = 0;
  for (let i = 0; i < n; i++) {
    const d = values[i] - mean;
    sq += d * d;
  }
  const variance = sq / n;
  const sd = Math.sqrt(variance);

  if (!Number.isFinite(sd) || sd <= 1e-15) {
    return { values: new Array<number>(n).fill(0), mean, sd: 0 };
  }

  const out = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    out[i] = (values[i] - mean) / sd;
  }
  return { values: out, mean, sd };
}

/**
 * ガウス平均変化コスト（残差平方和 SSE）に対する BIC 相当ペナルティ。
 * penalty = 2 * sigma2 * ln(n)
 */
export function bicPenalty(n: number, sigma2: number): number {
  if (!Number.isFinite(n) || n < 2 || !Number.isFinite(sigma2) || sigma2 <= 0) {
    return 0;
  }
  return 2 * sigma2 * Math.log(n);
}

function segmentMean(
  prefix1: Float64Array,
  start: number,
  end: number,
): number {
  const len = end - start;
  if (len <= 0) return 0;
  return (prefix1[end] - prefix1[start]) / len;
}

function buildPrefix1(values: readonly number[]): Float64Array {
  const n = values.length;
  const p1 = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) {
    p1[i + 1] = p1[i] + values[i];
  }
  return p1;
}

/**
 * 変化点候補に対して以下の 3 条件を順に適用し、印が多すぎないように整理する：
 * (b) 隣り合う変化点の間隔が minSegment 未満なら効果の大きい側を残して統合
 * (c) 前後区間の平均差が minEffectSd * sd 未満の変化点を除く
 * (a) maxChangePoints を超える場合は効果（前後平均差の絶対値）の大きい順に残す
 */
export function filterAndMergeChangePoints(
  values: readonly number[],
  rawIndices: readonly number[],
  options: {
    readonly minSegment?: number;
    readonly maxChangePoints?: number;
    readonly minEffectSd?: number;
  } = {},
): number[] {
  const n = values.length;
  const minSegment = Math.max(
    1,
    Math.trunc(options.minSegment ?? CHANGEPOINT_DEFAULTS.minSegment),
  );
  const maxChangePoints = Math.max(
    0,
    Math.trunc(options.maxChangePoints ?? CHANGEPOINT_DEFAULTS.maxChangePoints),
  );
  const minEffectSd = Math.max(
    0,
    options.minEffectSd ?? CHANGEPOINT_DEFAULTS.minEffectSd,
  );

  if (n < 2 * minSegment || maxChangePoints === 0 || rawIndices.length === 0) {
    return [];
  }

  const { sd } = standardize(values);
  if (sd <= 1e-15) return [];

  const prefix1 = buildPrefix1(values);

  // 有効範囲 [minSegment, n - minSegment] に収まる重複なし昇順リストへ正規化
  const uniqueSet = new Set<number>();
  for (const idx of rawIndices) {
    if (Number.isInteger(idx) && idx >= minSegment && idx <= n - minSegment) {
      uniqueSet.add(idx);
    }
  }
  const indices = Array.from(uniqueSet).sort((a, b) => a - b);
  if (indices.length === 0) return [];

  const effectAt = (list: readonly number[], pos: number): number => {
    const prev = pos === 0 ? 0 : list[pos - 1];
    const curr = list[pos];
    const next = pos === list.length - 1 ? n : list[pos + 1];
    const mBefore = segmentMean(prefix1, prev, curr);
    const mAfter = segmentMean(prefix1, curr, next);
    return Math.abs(mAfter - mBefore);
  };

  // (b) 隣り合う変化点が minSegment 未満なら、効果の小さい側を取り除いて統合する
  while (indices.length >= 2) {
    let closestPos = -1;
    let closestDist = Number.POSITIVE_INFINITY;
    for (let i = 0; i < indices.length - 1; i++) {
      const dist = indices[i + 1] - indices[i];
      if (dist < minSegment && dist < closestDist) {
        closestDist = dist;
        closestPos = i;
      }
    }
    if (closestPos < 0) break;

    const effLeft = effectAt(indices, closestPos);
    const effRight = effectAt(indices, closestPos + 1);
    if (effLeft >= effRight) {
      indices.splice(closestPos + 1, 1);
    } else {
      indices.splice(closestPos, 1);
    }
  }

  // (c) 前後平均の差が系列標準偏差の minEffectSd 倍未満の変化点を小さい順に取り除く
  const threshold = minEffectSd * sd;
  if (threshold > 0) {
    while (indices.length > 0) {
      let weakestPos = -1;
      let weakestEff = Number.POSITIVE_INFINITY;
      for (let i = 0; i < indices.length; i++) {
        const eff = effectAt(indices, i);
        if (eff < weakestEff) {
          weakestEff = eff;
          weakestPos = i;
        }
      }
      if (weakestPos >= 0 && weakestEff < threshold) {
        indices.splice(weakestPos, 1);
      } else {
        break;
      }
    }
  }

  // (a) maxChangePoints を超える場合は効果の小さい変化点から順に打ち切る
  while (indices.length > maxChangePoints) {
    let weakestPos = 0;
    let weakestEff = Number.POSITIVE_INFINITY;
    for (let i = 0; i < indices.length; i++) {
      const eff = effectAt(indices, i);
      if (eff < weakestEff) {
        weakestEff = eff;
        weakestPos = i;
      }
    }
    indices.splice(weakestPos, 1);
  }

  return indices;
}

/**
 * PELT（Pruned Exact Linear Time）法による平均変化点の検出。
 * 系列を事前に z 化し、ガウス尤度（一定分散）の残差平方和コスト + BIC 相当ペナルティを最小化する。
 * 返す各インデックス idx は「新しい区間が始まる最初の位置」（0 < idx < n）。
 */
export function detectChangePoints(
  values: readonly number[],
  options: ChangePointOptions = {},
): number[] {
  const minSegment = Math.max(
    1,
    Math.trunc(options.minSegment ?? CHANGEPOINT_DEFAULTS.minSegment),
  );
  const maxChangePoints = Math.max(
    0,
    Math.trunc(options.maxChangePoints ?? CHANGEPOINT_DEFAULTS.maxChangePoints),
  );
  const penaltyOpt = options.penalty ?? CHANGEPOINT_DEFAULTS.penalty;

  const n = values.length;
  if (n < 2 * minSegment || maxChangePoints === 0) return [];
  for (let i = 0; i < n; i++) {
    if (!Number.isFinite(values[i])) return [];
  }

  const { values: z, sd } = standardize(values);
  if (sd <= 1e-15) return [];

  const beta =
    penaltyOpt === "bic"
      ? bicPenalty(n, 1)
      : Number.isFinite(penaltyOpt) && penaltyOpt > 0
        ? penaltyOpt
        : bicPenalty(n, 1);

  // O(1) で区間 [s, e) の残差平方和 SSE を計算するための累積和
  const prefix1 = new Float64Array(n + 1);
  const prefix2 = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) {
    const v = z[i];
    prefix1[i + 1] = prefix1[i] + v;
    prefix2[i + 1] = prefix2[i] + v * v;
  }

  const segCost = (s: number, e: number): number => {
    const len = e - s;
    const sum = prefix1[e] - prefix1[s];
    const sumSq = prefix2[e] - prefix2[s];
    const sse = sumSq - (sum * sum) / len;
    return sse > 0 ? sse : 0;
  };

  const F = new Float64Array(n + 1);
  F.fill(Number.POSITIVE_INFINITY);
  const prev = new Int32Array(n + 1);
  prev.fill(0);

  F[0] = -beta;

  // 区間長 minSegment 以上を満たす最初の領域 [minSegment, 2*minSegment - 1]
  const firstSplitLimit = Math.min(n, 2 * minSegment - 1);
  for (let t = minSegment; t <= firstSplitLimit; t++) {
    F[t] = segCost(0, t);
    prev[t] = 0;
  }

  // 候補集合 R（s = 0 から開始し、時刻 t ごとに u = t - minSegment を追加・剪定）
  let candidates: number[] = [0];

  for (let t = 2 * minSegment; t <= n; t++) {
    const u = t - minSegment;
    const fu = F[u];

    // Exact PELT 剪定：
    // 任意の tau >= t に対し u = t - minSegment は有効な分割点であり、
    // SSE の優加法性 SSE(s, u) + SSE(u, tau) <= SSE(s, tau) より、
    // F[s] + SSE(s, u) >= F[u] となる候補 s は今後どの tau >= t でも最適にならない。
    const nextCandidates: number[] = [];
    for (let k = 0; k < candidates.length; k++) {
      const s = candidates[k];
      if (F[s] + segCost(s, u) < fu) {
        nextCandidates.push(s);
      }
    }
    nextCandidates.push(u);
    candidates = nextCandidates;

    let bestCost = Number.POSITIVE_INFINITY;
    let bestS = 0;
    for (let k = 0; k < candidates.length; k++) {
      const s = candidates[k];
      const cost = F[s] + segCost(s, t) + beta;
      if (cost < bestCost) {
        bestCost = cost;
        bestS = s;
      }
    }
    F[t] = bestCost;
    prev[t] = bestS;
  }

  // 逆追跡して分割インデックスを昇順に取り出す
  const raw: number[] = [];
  let cur = prev[n];
  while (cur > 0) {
    raw.push(cur);
    cur = prev[cur];
  }
  raw.reverse();

  if (raw.length <= maxChangePoints) {
    return raw;
  }

  // 上限を超える場合は元の値スケールでの前後平均差が大きい順に残す
  return filterAndMergeChangePoints(values, raw, {
    minSegment,
    maxChangePoints,
    minEffectSd: 0,
  });
}

/**
 * DatePoint 系列の変化点を検出し、日付・インデックス・前後平均・向き（「上」|「下」）に変換して返す。
 * 印が多すぎないよう、(a) maxChangePoints、(b) minSegment 未満の統合、(c) 標準偏差 0.5 倍未満の除外を行う。
 */
export function changePointDates(
  points: readonly DatePoint[],
  options: ChangePointDateOptions = {},
): ChangePointDate[] {
  const sorted = cleanSortedPoints(points);
  const n = sorted.length;
  const minSegment = Math.max(
    1,
    Math.trunc(options.minSegment ?? CHANGEPOINT_DEFAULTS.minSegment),
  );
  const maxChangePoints = Math.max(
    0,
    Math.trunc(options.maxChangePoints ?? CHANGEPOINT_DEFAULTS.maxChangePoints),
  );
  const minEffectSd = Math.max(
    0,
    options.minEffectSd ?? CHANGEPOINT_DEFAULTS.minEffectSd,
  );

  if (n < 2 * minSegment || maxChangePoints === 0) return [];

  const values = sorted.map((p) => p.value);
  // フィルタ前の候補を十分取るため、PELT 側の上限は広めにせず必要最小限だけ確保する
  const rawIndices = detectChangePoints(values, {
    penalty: options.penalty,
    minSegment,
    maxChangePoints: Math.max(maxChangePoints * 2, 16),
  });
  if (rawIndices.length === 0) return [];

  const kept = filterAndMergeChangePoints(values, rawIndices, {
    minSegment,
    maxChangePoints,
    minEffectSd,
  });
  if (kept.length === 0) return [];

  const prefix1 = buildPrefix1(values);
  const out: ChangePointDate[] = [];
  for (let i = 0; i < kept.length; i++) {
    const prevIdx = i === 0 ? 0 : kept[i - 1];
    const idx = kept[i];
    const nextIdx = i === kept.length - 1 ? n : kept[i + 1];
    const meanBefore = segmentMean(prefix1, prevIdx, idx);
    const meanAfter = segmentMean(prefix1, idx, nextIdx);
    out.push({
      date: sorted[idx].date,
      index: idx,
      meanBefore,
      meanAfter,
      direction: meanAfter >= meanBefore ? "上" : "下",
    });
  }
  return out;
}

/**
 * 日次系列を週平均にダウンサンプルしてから PELT で変化点を検出し、
 * 日次系列上の日付・インデックスへ戻して返す。
 */
export function detectOnWeekly(
  dailyPoints: readonly DatePoint[],
  options: ChangePointDateOptions = {},
): ChangePointDate[] {
  const sortedDaily = cleanSortedPoints(dailyPoints);
  if (sortedDaily.length === 0) return [];

  const weekly = aggregateMean(sortedDaily, "w");
  const weeklyCps = changePointDates(weekly, options);
  if (weeklyCps.length === 0) return [];

  const dateToDailyIndex = new Map<string, number>();
  for (let i = 0; i < sortedDaily.length; i++) {
    dateToDailyIndex.set(sortedDaily[i].date, i);
  }

  return weeklyCps.map((cp) => ({
    date: cp.date,
    index: dateToDailyIndex.get(cp.date) ?? cp.index,
    meanBefore: cp.meanBefore,
    meanAfter: cp.meanAfter,
    direction: cp.direction,
  }));
}
