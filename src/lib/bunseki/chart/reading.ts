import {
  FAN_EVAL_HORIZON_DAYS,
  memoizedChangePoints,
  memoizedFanEvaluation,
  type ChangePointDirection,
  type FanComparisonResult,
  type FanCoverageResult,
  type FanMethod,
} from "../advanced";
import { diffDays } from "../anomalyRules";
import type { DatePoint } from "../correlation";
import type { Obs } from "../marketTypes";
import { clipToWindow, rangeWindow } from "../timeline";
import type { WeatherDay } from "../weatherHistory";
import {
  backtestShapes,
  type BacktestShapeId,
  type BacktestShapeResult,
} from "./backtest";
import {
  DEFAULT_MA_PERIODS,
  indicatorSummary,
  maRegime,
  mtfAlignment,
  unitLabel,
  type IndicatorSummary,
  type MaDirection,
  type MtfAlignmentResult,
} from "./indicators";
import { aggregateClose, aggregateMean, TF_LABEL, type Tf } from "./timeframe";

export type ReadingSeriesId =
  | "usdjpy"
  | "us10y"
  | "jp10y"
  | "cot-jpy"
  | "weather"
  | "watcher";

export const READING_SERIES_ORDER: readonly ReadingSeriesId[] = [
  "usdjpy",
  "us10y",
  "jp10y",
  "cot-jpy",
  "weather",
  "watcher",
];

export const BACKTEST_SECTION_HEADING =
  "過去5年でその形が出た後20本の変化の分布。過去の値動きの説明で、将来を示すものではありません";

export const CHART_READING_METHOD_LINE =
  "移動平均は日・週足で5本と20本（月・年足は3本と12本）、ボリンジャーは20本・±2σ、RSIは14本、よく止まった水準と答え合わせは過去5年を対象にエピソードの最初の足だけを1件として数え、ローソク足と各指標は終値から作成しています。";

export interface ChartReadingBacktestRow {
  readonly shape: BacktestShapeId;
  readonly label: string;
  readonly ok: boolean;
  readonly n: number;
  readonly upPct: number | null;
  readonly pastRateText: string | null;
  readonly medianText: string | null;
}

export interface ChartReadingMtfEntry {
  readonly tf: "d" | "w" | "m";
  readonly label: "日" | "週" | "月";
  readonly direction: MaDirection;
}

export interface ChartReadingSeries {
  readonly id: ReadingSeriesId;
  readonly label: string;
  readonly frequencyLabel: "日次" | "週次" | "月次";
  readonly effectiveTf: Tf;
  readonly effectiveTfLabel: string;
  readonly available: boolean;
  readonly summary: IndicatorSummary | null;
  readonly maText: string;
  readonly lastCrossText: string | null;
  readonly bbText: string;
  readonly rsiText: string;
  readonly levelsText: string;
  readonly mtfEntries: readonly ChartReadingMtfEntry[];
  readonly mtfAlignment: MtfAlignmentResult | null;
  readonly mtfText: string;
  readonly backtest: readonly ChartReadingBacktestRow[];
}

export interface ChartReadingChangePointItem {
  readonly date: string;
  readonly direction: ChangePointDirection;
  readonly meanBefore: number;
  readonly meanAfter: number;
  readonly directionText: string;
}

export interface ChartReadingChangePointGroup {
  readonly id: ReadingSeriesId;
  readonly label: string;
  readonly available: boolean;
  readonly points: readonly ChartReadingChangePointItem[];
}

export interface ChartReadingFanComparison {
  readonly id: "usdjpy" | "us10y" | "jp10y";
  readonly label: string;
  readonly available: boolean;
  readonly evalHorizonDays: number;
  readonly quantileCov: FanCoverageResult | null;
  readonly garchCov: FanCoverageResult | null;
  readonly winner: FanMethod | null;
  readonly winnerLabel: string;
  readonly quantileText: string;
  readonly garchText: string;
  readonly quantileWidthText: string;
  readonly garchWidthText: string;
  readonly comparison: FanComparisonResult | null;
  readonly ratioText: string;
}

export interface ChartReadingData {
  readonly selectedTf: Tf;
  readonly selectedTfLabel: string;
  readonly series: readonly ChartReadingSeries[];
  readonly changePoints: readonly ChartReadingChangePointGroup[];
  readonly fanComparisons: readonly ChartReadingFanComparison[];
}

export interface BuildChartReadingInput {
  readonly todayJst: string;
  readonly tf: Tf;
  readonly city: string;
  readonly watcherRegionLabel: string;
  readonly watcherRegionKey?: string;
  readonly usdjpy?: readonly Obs[];
  readonly us10y?: readonly Obs[];
  readonly jp10y?: readonly Obs[];
  readonly cotJpy?: readonly Obs[];
  readonly weatherDays?: readonly WeatherDay[];
  readonly watcherPoints?: readonly DatePoint[];
}

function cleanSortedUpTo(
  points:
    | readonly { readonly date: string; readonly value: number }[]
    | undefined,
  todayJst: string,
): DatePoint[] {
  if (!points || points.length === 0) return [];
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

function latestContiguousSegment(
  points: readonly DatePoint[],
  maxGapDays: number,
): DatePoint[] {
  if (points.length <= 1) return [...points];
  let start = points.length - 1;
  while (start > 0) {
    if (diffDays(points[start - 1].date, points[start].date) > maxGapDays) {
      break;
    }
    start -= 1;
  }
  return points.slice(start);
}

function formatSigned(value: number, digits: number, suffix: string): string {
  const rounded = Number(value.toFixed(digits));
  const absText = Math.abs(rounded).toFixed(digits);
  if (rounded > 0) return `+${absText}${suffix}`;
  if (rounded < 0) return `−${absText}${suffix}`;
  return `${absText}${suffix}`;
}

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

interface SeriesSpec {
  readonly id: ReadingSeriesId;
  readonly memoId: string;
  readonly label: string;
  readonly frequency: "daily" | "weekly" | "monthly";
  readonly frequencyLabel: "日次" | "週次" | "月次";
  readonly kind: "pct" | "diff";
  readonly aggregateMode: "close" | "mean";
  readonly rawPoints: readonly DatePoint[];
  readonly formatLevel: (v: number) => string;
  readonly formatWidth: (v: number) => string;
  readonly formatDelta: (v: number) => string;
}

function effectiveTfForFrequency(
  freq: "daily" | "weekly" | "monthly",
  tf: Tf,
): Tf {
  if (freq === "daily") return tf;
  if (freq === "weekly") return tf === "d" ? "w" : tf;
  return tf === "d" || tf === "w" ? "m" : tf;
}

function aggregateForTf(
  rawPoints: readonly DatePoint[],
  freq: "daily" | "weekly" | "monthly",
  mode: "close" | "mean",
  tf: Tf,
): DatePoint[] {
  if (rawPoints.length === 0) return [];
  if (freq === "daily") {
    if (tf === "d") return [...rawPoints];
    return mode === "mean"
      ? aggregateMean(rawPoints, tf)
      : aggregateClose(rawPoints, tf);
  }
  if (freq === "weekly") {
    if (tf === "w") return [...rawPoints];
    return aggregateClose(rawPoints, tf);
  }
  // monthly
  if (tf === "m") return [...rawPoints];
  return aggregateClose(rawPoints, tf);
}

function formatBacktestRow(
  res: BacktestShapeResult,
  formatDelta: (v: number) => string,
): ChartReadingBacktestRow {
  if (!res.ok || res.upRatio === null || res.median === null) {
    return {
      shape: res.shape,
      label: res.label,
      ok: false,
      n: res.n,
      upPct: null,
      pastRateText: null,
      medianText: null,
    };
  }
  const upPct = Math.round(res.upRatio * 100);
  return {
    shape: res.shape,
    label: res.label,
    ok: true,
    n: res.n,
    upPct,
    pastRateText: `上昇 ${upPct}%（${res.n}件）`,
    medianText: formatDelta(res.median),
  };
}

function buildOneSeries(
  spec: SeriesSpec,
  selectedTf: Tf,
  todayJst: string,
): ChartReadingSeries {
  const effectiveTf = effectiveTfForFrequency(spec.frequency, selectedTf);
  const effectiveTfLabel = TF_LABEL[effectiveTf];
  const win5y = rangeWindow("5y", todayJst);

  if (spec.rawPoints.length === 0) {
    return {
      id: spec.id,
      label: spec.label,
      frequencyLabel: spec.frequencyLabel,
      effectiveTf,
      effectiveTfLabel,
      available: false,
      summary: null,
      maText: "取得できませんでした",
      lastCrossText: null,
      bbText: "取得できませんでした",
      rsiText: "取得できませんでした",
      levelsText: "取得できませんでした",
      mtfEntries: [],
      mtfAlignment: null,
      mtfText: "取得できませんでした",
      backtest: backtestShapes({
        closes: [],
        tf: effectiveTf,
        kind: spec.kind,
        horizonBars: 20,
        lookbackYears: 5,
      }).map((r) => formatBacktestRow(r, spec.formatDelta)),
    };
  }

  const aggCloses = aggregateForTf(
    spec.rawPoints,
    spec.frequency,
    spec.aggregateMode,
    effectiveTf,
  );
  const closes5y = clipToWindow(aggCloses, win5y.from, todayJst);
  const summarySource =
    effectiveTf === "y" || closes5y.length < 25 ? aggCloses : closes5y;

  const summary = indicatorSummary(summarySource, effectiveTf, spec.kind);

  const maText = summary.regime ? summary.regime.text : "例が少ない";
  let lastCrossText: string | null = null;
  if (summary.regime?.lastCross) {
    const dirWord =
      summary.regime.lastCross.kind === "up" ? "上向き" : "下向き";
    const agoWord =
      summary.regime.lastCross.barsAgo === 0
        ? currentBarLabel(effectiveTf)
        : `${summary.regime.lastCross.barsAgo}${unitLabel(effectiveTf)}前`;
    lastCrossText = `最後の交差：${dirWord}（${agoWord}）`;
  }

  const bbText = summary.bb
    ? `${summary.bb.text}（中心 ${spec.formatLevel(summary.bb.mid)}）`
    : "例が少ない";

  const rsiText = summary.rsi
    ? `${summary.rsi.word}（${Math.round(summary.rsi.value)}）`
    : "例が少ない";

  const levelsText =
    summary.levels.length > 0
      ? summary.levels
          .slice(0, 2)
          .map((lv) => `${lv.kind}（${spec.formatLevel(lv.level)}）`)
          .join("・")
      : "該当なし";

  // 複数の足の一致（日・週・月のうち取れる足だけ）
  const regimeForTf = (targetTf: "d" | "w" | "m") => {
    const pts = aggregateForTf(
      spec.rawPoints,
      spec.frequency,
      spec.aggregateMode,
      targetTf,
    );
    const pts5y = clipToWindow(pts, win5y.from, todayJst);
    const src = pts5y.length >= 25 ? pts5y : pts;
    const { short, long } = DEFAULT_MA_PERIODS[targetTf];
    return maRegime(src, short, long, targetTf);
  };

  const dailyRegime = spec.frequency === "daily" ? regimeForTf("d") : null;
  const weeklyRegime =
    spec.frequency === "daily" || spec.frequency === "weekly"
      ? regimeForTf("w")
      : null;
  const monthlyRegime = regimeForTf("m");

  const mtfEntries: ChartReadingMtfEntry[] = [];
  if (dailyRegime) {
    mtfEntries.push({ tf: "d", label: "日", direction: dailyRegime.direction });
  }
  if (weeklyRegime) {
    mtfEntries.push({
      tf: "w",
      label: "週",
      direction: weeklyRegime.direction,
    });
  }
  if (monthlyRegime) {
    mtfEntries.push({
      tf: "m",
      label: "月",
      direction: monthlyRegime.direction,
    });
  }

  const alignment = mtfAlignment({
    daily: dailyRegime,
    weekly: weeklyRegime,
    monthly: monthlyRegime,
  });

  let mtfText: string;
  if (alignment) {
    mtfText = alignment.text;
  } else if (spec.frequency === "monthly" && monthlyRegime) {
    mtfText = "月足のみのため複数足の比較対象外";
  } else {
    mtfText = "例が少ない";
  }

  const backtestRaw = backtestShapes({
    closes: aggCloses,
    tf: effectiveTf,
    kind: spec.kind,
    horizonBars: 20,
    lookbackYears: 5,
  });

  return {
    id: spec.id,
    label: spec.label,
    frequencyLabel: spec.frequencyLabel,
    effectiveTf,
    effectiveTfLabel,
    available: true,
    summary,
    maText,
    lastCrossText,
    bbText,
    rsiText,
    levelsText,
    mtfEntries,
    mtfAlignment: alignment,
    mtfText,
    backtest: backtestRaw.map((r) => formatBacktestRow(r, spec.formatDelta)),
  };
}

function formatCoveragePct(cov: FanCoverageResult | null): string {
  if (!cov) return "例が少ない";
  const p50 = Math.round(cov.coverage50 * 100);
  const p90 = Math.round(cov.coverage90 * 100);
  return `50%帯 ${p50}% ／ 90%帯 ${p90}%（n=${cov.n}）`;
}

function formatCoverageWidth(
  cov: FanCoverageResult | null,
  formatWidth: (v: number) => string,
): string {
  if (!cov) return "—";
  return `50%帯 ${formatWidth(cov.avgWidth50)} ／ 90%帯 ${formatWidth(cov.avgWidth90)}`;
}

function fanMethodLabel(method: FanMethod | null): string {
  if (method === "garch") return "GARCH(1,1)";
  if (method === "quantile") return "経験分位";
  return "例が少ない";
}

function buildChangePointGroup(
  spec: SeriesSpec,
  todayJst: string,
): ChartReadingChangePointGroup {
  if (spec.rawPoints.length === 0) {
    return {
      id: spec.id,
      label: spec.label,
      available: false,
      points: [],
    };
  }
  const cps = memoizedChangePoints({
    id: spec.memoId,
    points: spec.rawPoints,
    frequency: spec.frequency,
    todayJst,
  });
  return {
    id: spec.id,
    label: spec.label,
    available: true,
    points: cps.map((cp) => ({
      date: cp.date,
      direction: cp.direction,
      meanBefore: cp.meanBefore,
      meanAfter: cp.meanAfter,
      directionText: `${cp.direction}向き（${spec.formatLevel(cp.meanBefore)} → ${spec.formatLevel(cp.meanAfter)}）`,
    })),
  };
}

function buildFanComparisonItem(
  spec: SeriesSpec & { readonly id: "usdjpy" | "us10y" | "jp10y" },
  todayJst: string,
): ChartReadingFanComparison {
  if (spec.rawPoints.length === 0) {
    return {
      id: spec.id,
      label: spec.label,
      available: false,
      evalHorizonDays: FAN_EVAL_HORIZON_DAYS,
      quantileCov: null,
      garchCov: null,
      winner: null,
      winnerLabel: "取得できませんでした",
      quantileText: "取得できませんでした",
      garchText: "取得できませんでした",
      quantileWidthText: "—",
      garchWidthText: "—",
      comparison: null,
      ratioText: "取得できませんでした",
    };
  }

  const evalRes = memoizedFanEvaluation({
    id: spec.id,
    points: spec.rawPoints,
    kind: spec.kind,
    todayJst,
  });

  const winner = evalRes.picked ? evalRes.picked.winner : null;
  const ratioText = evalRes.comparison
    ? `${evalRes.comparison.ratio.toFixed(2)}倍（${evalRes.comparison.state === "larger" ? "いまは普段より揺れが大きい" : evalRes.comparison.state === "smaller" ? "いまは普段より揺れが小さい" : "普段並み"}）`
    : "例が少ない";

  return {
    id: spec.id,
    label: spec.label,
    available: true,
    evalHorizonDays: evalRes.evalHorizonDays,
    quantileCov: evalRes.quantileCov,
    garchCov: evalRes.garchCov,
    winner,
    winnerLabel: fanMethodLabel(winner),
    quantileText: formatCoveragePct(evalRes.quantileCov),
    garchText: formatCoveragePct(evalRes.garchCov),
    quantileWidthText: formatCoverageWidth(
      evalRes.quantileCov,
      spec.formatWidth,
    ),
    garchWidthText: formatCoverageWidth(evalRes.garchCov, spec.formatWidth),
    comparison: evalRes.comparison,
    ratioText,
  };
}

/**
 * 取得済みの過去データを再利用して `<details id="chart-reading">` 向けの中立データを組み立てる。
 * 新規データ取得なし・副作用なし。
 */
export function buildChartReadingData(
  input: BuildChartReadingInput,
): ChartReadingData {
  const { todayJst, tf, city, watcherRegionLabel, watcherRegionKey } = input;

  const tempAll = (input.weatherDays ?? [])
    .filter(
      (d) =>
        d.date <= todayJst &&
        d.tempMean !== null &&
        Number.isFinite(d.tempMean),
    )
    .map((d) => ({ date: d.date, value: d.tempMean as number }))
    .sort((a, b) => a.date.localeCompare(b.date));
  const tempContiguous = latestContiguousSegment(tempAll, 45);

  const specs: readonly SeriesSpec[] = [
    {
      id: "usdjpy",
      memoId: "usdjpy",
      label: "ドル円",
      frequency: "daily",
      frequencyLabel: "日次",
      kind: "pct",
      aggregateMode: "close",
      rawPoints: cleanSortedUpTo(input.usdjpy, todayJst),
      formatLevel: (v) => `${v.toFixed(1)}円`,
      formatWidth: (v) => `${v.toFixed(1)}円`,
      formatDelta: (v) => formatSigned(v * 100, 1, "%"),
    },
    {
      id: "us10y",
      memoId: "us10y",
      label: "米10年",
      frequency: "daily",
      frequencyLabel: "日次",
      kind: "diff",
      aggregateMode: "close",
      rawPoints: cleanSortedUpTo(input.us10y, todayJst),
      formatLevel: (v) => `${v.toFixed(2)}%`,
      formatWidth: (v) => `${v.toFixed(2)}pt`,
      formatDelta: (v) => formatSigned(v, 2, "pt"),
    },
    {
      id: "jp10y",
      memoId: "jp10y",
      label: "日10年",
      frequency: "daily",
      frequencyLabel: "日次",
      kind: "diff",
      aggregateMode: "close",
      rawPoints: cleanSortedUpTo(input.jp10y, todayJst),
      formatLevel: (v) => `${v.toFixed(2)}%`,
      formatWidth: (v) => `${v.toFixed(2)}pt`,
      formatDelta: (v) => formatSigned(v, 2, "pt"),
    },
    {
      id: "cot-jpy",
      memoId: "cot-jpy",
      label: "CFTC円",
      frequency: "weekly",
      frequencyLabel: "週次",
      kind: "diff",
      aggregateMode: "close",
      rawPoints: cleanSortedUpTo(input.cotJpy, todayJst),
      formatLevel: (v) => formatSigned(v, 1, "%"),
      formatWidth: (v) => `${v.toFixed(1)}pt`,
      formatDelta: (v) => formatSigned(v, 1, "pt"),
    },
    {
      id: "weather",
      memoId: `weather-${city}`,
      label: `${city}の気温`,
      frequency: "daily",
      frequencyLabel: "日次",
      kind: "diff",
      aggregateMode: "mean",
      rawPoints: tempContiguous,
      formatLevel: (v) => `${v.toFixed(1)}℃`,
      formatWidth: (v) => `${v.toFixed(1)}℃`,
      formatDelta: (v) => formatSigned(v, 1, "℃"),
    },
    {
      id: "watcher",
      memoId: `watcher-${watcherRegionKey ?? watcherRegionLabel}`,
      label: `景況感（${watcherRegionLabel}）`,
      frequency: "monthly",
      frequencyLabel: "月次",
      kind: "diff",
      aggregateMode: "close",
      rawPoints: cleanSortedUpTo(input.watcherPoints, todayJst),
      formatLevel: (v) => `DI ${v.toFixed(1)}`,
      formatWidth: (v) => `${v.toFixed(1)}pt`,
      formatDelta: (v) => formatSigned(v, 1, ""),
    },
  ];

  const fanTargetSpecs = specs.filter(
    (s): s is SeriesSpec & { readonly id: "usdjpy" | "us10y" | "jp10y" } =>
      s.id === "usdjpy" || s.id === "us10y" || s.id === "jp10y",
  );

  return {
    selectedTf: tf,
    selectedTfLabel: TF_LABEL[tf],
    series: specs.map((spec) => buildOneSeries(spec, tf, todayJst)),
    changePoints: specs.map((spec) => buildChangePointGroup(spec, todayJst)),
    fanComparisons: fanTargetSpecs.map((spec) =>
      buildFanComparisonItem(spec, todayJst),
    ),
  };
}
