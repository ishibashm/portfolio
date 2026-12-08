import type { DatePoint } from "../correlation";

export type SeasonStrengthWord =
  | "季節の影響が強い"
  | "季節の影響はある程度"
  | "季節の影響は小さい";

/**
 * Cleveland et al. (1990) の STL（月次・周期 12）の標準既定値。
 * - seasonalWindow: 季節の cycle-subseries 平滑窓（奇数、7 または 13 が標準）
 * - trendWindow: 傾向平滑窓（period の約 1.5〜1.75 倍の奇数、Cleveland 式 ceil(1.5*p/(1-1.5/ns))）
 * - lowPassWindow: 低域通過フィルタの Loess 窓（period 以上の最小奇数）
 * - innerIterations: 内側ループ反復回数
 * - outerIterations: 外側ロバスト反復回数（robust=true 時のみ使用）
 */
export const STL_DEFAULTS = {
  period: 12,
  seasonalWindow: 13,
  trendWindow: 21,
  lowPassWindow: 13,
  innerIterations: 2,
  outerIterations: 15,
  robust: false,
} as const;

export interface StlOptions {
  /** 1周期の長さ（月次なら 12） */
  readonly period?: number;
  /** ロバスト重みの外側反復を行うか（既定 false） */
  readonly robust?: boolean;
  /** 季節サブ系列の Loess 窓幅（奇数、既定 13） */
  readonly seasonalWindow?: number;
  /** 傾向の Loess 窓幅（奇数、省略時は period と seasonalWindow から自動算出） */
  readonly trendWindow?: number;
  /** 低域通過フィルタの Loess 窓幅（奇数、省略時は period 以上の最小奇数） */
  readonly lowPassWindow?: number;
  /** 内側ループの反復回数（既定 2） */
  readonly innerIterations?: number;
  /** 外側ロバスト反復回数（robust=true 時、既定 15） */
  readonly outerIterations?: number;
}

export interface StlResult {
  readonly trend: readonly DatePoint[];
  readonly seasonal: readonly DatePoint[];
  readonly remainder: readonly DatePoint[];
  /** Wang et al. (2006) 定義の季節の強さ（0〜1） */
  readonly seasonalStrength: number;
  /** Wang et al. (2006) 定義の傾向の強さ（0〜1） */
  readonly trendStrength: number;
  /** 季節の強さを表す画面用の言葉 */
  readonly seasonalWord: SeasonStrengthWord;
  /** 使用した周期 */
  readonly period: number;
  /** 欠測月の補間は行わない方針のため常に 0 */
  readonly interpolatedMonths: 0;
}

const YM_RE = /^(\d{4})-(\d{2})/;

function nextOdd(x: number): number {
  const n = Math.max(3, Math.ceil(x));
  return n % 2 === 0 ? n + 1 : n;
}

function defaultTrendWindow(period: number, seasonalWindow: number): number {
  const denom = Math.max(0.2, 1 - 1.5 / seasonalWindow);
  return nextOdd((1.5 * period) / denom);
}

function defaultLowPassWindow(period: number): number {
  return period % 2 === 0 ? period + 1 : Math.max(3, period);
}

function parseMonthIndex(date: string): number | null {
  const m = YM_RE.exec(date);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    month < 1 ||
    month > 12
  ) {
    return null;
  }
  return year * 12 + (month - 1);
}

/**
 * 季節の強さ（0〜1）を画面用の言葉に変換する。
 * - 0.64 以上: 「季節の影響が強い」
 * - 0.3 未満: 「季節の影響は小さい」
 * - その他: 「季節の影響はある程度」
 */
export function seasonWord(strength: number): SeasonStrengthWord {
  if (!Number.isFinite(strength) || strength < 0.3) {
    return "季節の影響は小さい";
  }
  if (strength >= 0.64) {
    return "季節の影響が強い";
  }
  return "季節の影響はある程度";
}

function tricube(u: number): number {
  if (u >= 1) return 0;
  if (u <= 0) return 1;
  const t = 1 - u * u * u;
  return t * t * t;
}

function bisquare(u: number): number {
  if (u >= 1) return 0;
  if (u <= 0) return 1;
  const t = 1 - u * u;
  return t * t;
}

/**
 * 等間隔インデックス x = 0, 1, ..., n-1 の点に対する Loess 評価（次数 0 または 1）。
 * 評価点 xEval は整数範囲外（-1 や n）にも対応する（季節サブ系列の前後1点延長用）。
 */
function loessAt(
  ys: readonly number[],
  robustWeights: readonly number[] | null,
  xEval: number,
  span: number,
  degree: 0 | 1,
): number {
  const n = ys.length;
  if (n === 0) return 0;
  if (n === 1) return ys[0];

  const q = Math.max(1, Math.trunc(span));

  let left: number;
  let right: number;
  let maxDist: number;

  if (q >= n) {
    left = 0;
    right = n - 1;
    const baseDist = Math.max(Math.abs(xEval - 0), Math.abs(n - 1 - xEval));
    maxDist = baseDist + (q - n) / 2;
  } else {
    // 最も近い q 点の連続区間 [left, right] を決定
    const clamped = Math.max(0, Math.min(n - 1, Math.round(xEval)));
    const half = Math.floor(q / 2);
    left = clamped - half;
    right = left + q - 1;
    if (left < 0) {
      left = 0;
      right = q - 1;
    } else if (right >= n) {
      right = n - 1;
      left = n - q;
    }
    maxDist = Math.max(Math.abs(xEval - left), Math.abs(right - xEval));
  }

  if (maxDist <= 0) {
    return ys[Math.max(0, Math.min(n - 1, Math.round(xEval)))];
  }

  // 端点が完全に重み 0 にならないよう、q <= n でも境界の最大距離を微小に緩めない（Cleveland 準拠）。
  // ただしロバスト重みで全点の重みが 0 になった場合はフォールバックする。
  let sumW = 0;
  let sumWX = 0;
  let sumWY = 0;
  let sumWXX = 0;
  let sumWXY = 0;

  for (let i = left; i <= right; i++) {
    const dist = Math.abs(i - xEval);
    const rw = robustWeights ? robustWeights[i] : 1;
    const w = tricube(dist / maxDist) * rw;
    if (w <= 0) continue;
    const dx = i - xEval;
    const y = ys[i];
    sumW += w;
    sumWY += w * y;
    if (degree === 1) {
      sumWX += w * dx;
      sumWXX += w * dx * dx;
      sumWXY += w * dx * y;
    }
  }

  if (sumW <= 0) {
    // ロバスト重みがゼロ集中した場合はロバスト重みなしで再計算
    if (robustWeights) {
      return loessAt(ys, null, xEval, span, degree);
    }
    const idx = Math.max(0, Math.min(n - 1, Math.round(xEval)));
    return ys[idx];
  }

  if (degree === 0) {
    return sumWY / sumW;
  }

  // dx = i - xEval なので切片 a がそのまま xEval での推定値になる
  const det = sumW * sumWXX - sumWX * sumWX;
  if (Math.abs(det) <= 1e-12 * sumW * sumW) {
    return sumWY / sumW;
  }
  return (sumWXX * sumWY - sumWX * sumWXY) / det;
}

function loessSeries(
  ys: readonly number[],
  robustWeights: readonly number[] | null,
  span: number,
  degree: 0 | 1,
): number[] {
  const n = ys.length;
  const out = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    out[i] = loessAt(ys, robustWeights, i, span, degree);
  }
  return out;
}

/**
 * 窓幅 width の単純移動平均。入力長 m に対し、出力長は m - width + 1。
 */
function movingAverage(xs: readonly number[], width: number): number[] {
  const m = xs.length;
  const outLen = m - width + 1;
  if (outLen <= 0) return [];
  const out = new Array<number>(outLen);
  let sum = 0;
  for (let i = 0; i < width; i++) {
    sum += xs[i];
  }
  out[0] = sum / width;
  for (let i = 1; i < outLen; i++) {
    sum += xs[i + width - 1] - xs[i - 1];
    out[i] = sum / width;
  }
  return out;
}

/**
 * STL 低域通過フィルタ：
 * 長さ n + 2*period の系列に対し、MA(period) -> MA(period) -> MA(3) で長さ n に戻し、
 * さらに窓 lowPassWindow・次数 1 の Loess で平滑する。
 */
function lowPassFilter(
  extended: readonly number[],
  period: number,
  lowPassWindow: number,
): number[] {
  const ma1 = movingAverage(extended, period);
  const ma2 = movingAverage(ma1, period);
  const ma3 = movingAverage(ma2, 3);
  return loessSeries(ma3, null, lowPassWindow, 1);
}

function variance(xs: readonly number[]): number {
  const n = xs.length;
  if (n < 2) return 0;
  let sum = 0;
  for (let i = 0; i < n; i++) sum += xs[i];
  const mean = sum / n;
  let sq = 0;
  for (let i = 0; i < n; i++) {
    const d = xs[i] - mean;
    sq += d * d;
  }
  return sq / n;
}

function medianOf(xs: readonly number[]): number {
  if (xs.length === 0) return 0;
  const sorted = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * STL（Loess による季節・傾向分解）。
 *
 * 欠測月の扱い：数値の推測を避けるため、線形補間は行わず欠測月があれば null を返す。
 * 標本が 2 周期未満（月次で 24 か月未満）の場合も null を返す。
 *
 * 分解の厳密性：各点で trend + seasonal + remainder = 元の値 を満たす。
 */
export function stlDecompose(
  points: readonly DatePoint[],
  options: StlOptions = {},
): StlResult | null {
  const period = options.period ?? STL_DEFAULTS.period;
  const robust = options.robust ?? STL_DEFAULTS.robust;
  const seasonalWindow = nextOdd(
    options.seasonalWindow ?? STL_DEFAULTS.seasonalWindow,
  );
  const trendWindow = nextOdd(
    options.trendWindow ?? defaultTrendWindow(period, seasonalWindow),
  );
  const lowPassWindow = nextOdd(
    options.lowPassWindow ?? defaultLowPassWindow(period),
  );
  const innerIterations = Math.max(
    1,
    Math.trunc(options.innerIterations ?? STL_DEFAULTS.innerIterations),
  );
  const outerIterations = robust
    ? Math.max(
        1,
        Math.trunc(options.outerIterations ?? STL_DEFAULTS.outerIterations),
      )
    : 0;

  if (!Number.isInteger(period) || period < 2) return null;
  if (points.length < period * 2) return null;

  // 非有限値が含まれる場合は欠測として null を返す（補間しない）
  for (const p of points) {
    if (!Number.isFinite(p.value)) return null;
  }

  let ordered: DatePoint[];
  if (period === 12) {
    // 月次系列として年月で一意化・昇順整列し、欠測月がないか検査する
    const byMonth = new Map<number, DatePoint>();
    for (const p of points) {
      const mIdx = parseMonthIndex(p.date);
      if (mIdx === null) return null;
      byMonth.set(mIdx, { date: p.date, value: p.value });
    }
    const sortedMonthIndices = Array.from(byMonth.keys()).sort((a, b) => a - b);
    if (sortedMonthIndices.length < period * 2) return null;
    for (let i = 1; i < sortedMonthIndices.length; i++) {
      if (sortedMonthIndices[i] !== sortedMonthIndices[i - 1] + 1) {
        // 欠測月あり：補間せず null
        return null;
      }
    }
    ordered = sortedMonthIndices.map((mIdx) => byMonth.get(mIdx)!);
  } else {
    ordered = [...points].sort((a, b) => a.date.localeCompare(b.date));
    if (ordered.length < period * 2) return null;
  }

  const n = ordered.length;
  const y = ordered.map((p) => p.value);

  const trend = new Array<number>(n).fill(0);
  const seasonal = new Array<number>(n).fill(0);
  const robustWeights = new Array<number>(n).fill(1);
  const detrended = new Array<number>(n).fill(0);
  const deseasonalized = new Array<number>(n).fill(0);
  const extendedCycle = new Array<number>(n + 2 * period).fill(0);

  // 季節サブ系列は小標本（2〜数周期）で雑音を過学習しないよう次数 0（局所加重平均）を使う
  const seasonalDegree: 0 | 1 = 0;

  for (let outer = 0; outer <= outerIterations; outer++) {
    const rw = outer === 0 ? null : robustWeights;

    for (let inner = 0; inner < innerIterations; inner++) {
      // Step 1: デトレンド
      for (let i = 0; i < n; i++) {
        detrended[i] = y[i] - trend[i];
      }

      // Step 2: 季節 cycle-subseries の Loess 平滑（前後 1 周期ずつ延長）
      for (let c = 0; c < period; c++) {
        const subValues: number[] = [];
        const subWeights: number[] | null = rw ? [] : null;
        for (let idx = c; idx < n; idx += period) {
          subValues.push(detrended[idx]);
          if (subWeights && rw) subWeights.push(rw[idx]);
        }
        const m = subValues.length;
        // 前方延長（x = -1）
        extendedCycle[c] = loessAt(
          subValues,
          subWeights,
          -1,
          seasonalWindow,
          seasonalDegree,
        );
        // 本体（x = 0 .. m-1）
        for (let k = 0; k < m; k++) {
          extendedCycle[period + c + k * period] = loessAt(
            subValues,
            subWeights,
            k,
            seasonalWindow,
            seasonalDegree,
          );
        }
        // 後方延長（x = m）
        const endPos = period + c + m * period;
        if (endPos < extendedCycle.length) {
          extendedCycle[endPos] = loessAt(
            subValues,
            subWeights,
            m,
            seasonalWindow,
            seasonalDegree,
          );
        }
      }

      // Step 3: 低域通過フィルタ
      const lowPass = lowPassFilter(extendedCycle, period, lowPassWindow);

      // Step 4: 季節成分 = 平滑サブ系列 - 低域通過成分
      for (let i = 0; i < n; i++) {
        seasonal[i] = extendedCycle[period + i] - lowPass[i];
      }

      // Step 5: 季節調整済み系列
      for (let i = 0; i < n; i++) {
        deseasonalized[i] = y[i] - seasonal[i];
      }

      // Step 6: 傾向成分の Loess 平滑（次数 1）
      const newTrend = loessSeries(deseasonalized, rw, trendWindow, 1);
      for (let i = 0; i < n; i++) {
        trend[i] = newTrend[i];
      }
    }

    // 外側ループのロバスト重み更新
    if (outer < outerIterations) {
      const absRes = new Array<number>(n);
      for (let i = 0; i < n; i++) {
        absRes[i] = Math.abs(y[i] - (trend[i] + seasonal[i]));
      }
      const h = 6 * medianOf(absRes);
      if (h <= 1e-15) {
        break;
      }
      for (let i = 0; i < n; i++) {
        robustWeights[i] = bisquare(absRes[i] / h);
      }
    }
  }

  // 厳密に trend + seasonal + remainder = y となるよう残差を算出
  const remainder = new Array<number>(n);
  const seasonalPlusRem = new Array<number>(n);
  const trendPlusRem = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    const r = y[i] - (trend[i] + seasonal[i]);
    remainder[i] = r;
    seasonalPlusRem[i] = seasonal[i] + r;
    trendPlusRem[i] = trend[i] + r;
  }

  const varR = variance(remainder);
  const varSR = variance(seasonalPlusRem);
  const varTR = variance(trendPlusRem);

  const rawSeasonalStrength = varSR <= 1e-15 ? 0 : 1 - varR / varSR;
  const rawTrendStrength = varTR <= 1e-15 ? 0 : 1 - varR / varTR;

  const seasonalStrength = Math.max(0, Math.min(1, rawSeasonalStrength));
  const trendStrength = Math.max(0, Math.min(1, rawTrendStrength));

  return {
    trend: ordered.map((p, i) => ({ date: p.date, value: trend[i] })),
    seasonal: ordered.map((p, i) => ({ date: p.date, value: seasonal[i] })),
    remainder: ordered.map((p, i) => ({ date: p.date, value: remainder[i] })),
    seasonalStrength,
    trendStrength,
    seasonalWord: seasonWord(seasonalStrength),
    period,
    interpolatedMonths: 0,
  };
}
