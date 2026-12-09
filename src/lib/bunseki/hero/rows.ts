import { solarTermsForYear } from "@/lib/kanshi";
import { buildMonthlyCalendar, type CalendarDay } from "@/lib/monthlyCalendar";
import type { NationalCityWeather } from "@/lib/todayWeather/national";
import {
  memoizedChangePoints,
  memoizedStl,
  selectDailyFan,
  standardize,
  type ChangePointDate,
  type ChangePointDirection,
  type FanMethod,
} from "../advanced";
import {
  addDays,
  defaultIsHoliday,
  diffDays,
  sqForMonth,
} from "../anomalyRules";
import {
  eclipseDays,
  mercuryRetrogradePeriods,
  moonPhaseDays,
} from "../astroCalendar";
import { watcherForRegion, type CabinetWatcherData } from "../cabinetWatcher";
import {
  bollinger,
  DEFAULT_MA_PERIODS,
  indicatorSummary,
  keyLevels,
  smaPair,
  type IndicatorShortWord,
  type KeyLevel,
} from "../chart/indicators";
import {
  aggregateClose,
  aggregateMean,
  aggregateOhlc,
  barFan,
  monthlyOnlyAggregate,
  type BarFan,
  type MonthlyDrawAs,
  type Ohlc,
  type Tf,
} from "../chart/timeframe";
import {
  correlationMatrix,
  type CorrelationSeriesInput,
  type DatePoint,
} from "../correlation";
import type { CpiItemsData } from "../cpiItems";
import { VERIFIED_DEADLINES } from "../deadlines";
import type { BuildDecisionLinesResult } from "../decisionLines";
import { formatCorrelationRelation } from "../highlights";
import type { FetchResult, Obs } from "../marketTypes";
import { housingForPref, type MlitHousingData } from "../mlitHousing";
import { nextMoveDays } from "../movementTiming";
import {
  DEFAULT_PREF_CODE,
  HOUSING_SCOPE_OF_PREF,
  watcherRegionOfPref,
  type WatcherRegionKey,
} from "../region";
import { clipToWindow, rangeWindow } from "../timeline";
import type { WeatherDay } from "../weatherHistory";
import { buildAxis, type HeroAxis, type HeroRangeKey } from "./axis";
import {
  anchorEventPath,
  businessDaysBetween,
  EVENT_AVG_LABEL,
  eventWindowAverage,
  findFutureEvents,
  pastEventDates,
  type AnchoredEventPoint,
  type HeroEventItem,
} from "./events";
import { buildFanBand, type FanBand } from "./fan";
import {
  aggregateClimatologyBand,
  climatologyBand,
  monthlySeasonBand,
  type ClimatologyPoint,
  type MonthlySeasonBand,
} from "./seasonal";
import {
  positionWord,
  regimeWords,
  type PositionResult,
  type RegimeResult,
} from "./stats";

export type HeroTone = "good" | "bad" | "neutral";

export type HeroRowKind = "line" | "rates" | "koyomi-events" | "monthly";

export type HeroRowId =
  | "weather"
  | "usdjpy"
  | "koyomi-events"
  | "rates"
  | "cot-jpy"
  | "watcher"
  | "cpi"
  | "housing";

export interface HeroBollingerPoint {
  readonly date: string;
  readonly upper: number;
  readonly lower: number;
}

export interface HeroIndicatorOverlay {
  readonly bollinger: readonly HeroBollingerPoint[];
  readonly maShort: readonly DatePoint[];
  readonly maLong: readonly DatePoint[];
  readonly levels: readonly KeyLevel[];
}

export interface HeroChangePoint {
  readonly date: string;
  readonly direction: ChangePointDirection;
  readonly meanBefore: number;
  readonly meanAfter: number;
  readonly seriesId?: "us10y" | "jp10y";
}

export interface HeroSubSeries {
  readonly id: "us10y" | "jp10y";
  readonly shortLabel: string;
  readonly label: string;
  readonly points: readonly DatePoint[];
  readonly candles?: readonly Ohlc[];
  readonly fan?: FanBand | null;
  readonly fanMethod?: FanMethod;
  readonly fanInsufficient?: boolean;
  readonly indicators?: HeroIndicatorOverlay | null;
  readonly changePoints?: readonly HeroChangePoint[];
  readonly today: HeroTodaySummary;
  readonly relation?: string;
}

export interface HeroMark {
  readonly date: string;
  readonly endDate?: string;
  readonly label: string;
  readonly kind: string;
  readonly tone: HeroTone;
}

export interface HeroFlag {
  readonly date: string;
  readonly label: string;
  readonly kind: "sq" | "deadline" | "yearEnd" | "move";
  readonly daysUntil: number;
  readonly tone: HeroTone;
}

export interface HeroBeyondItem {
  readonly date: string;
  readonly label: string;
  readonly daysUntil: number;
  readonly tone: HeroTone;
}

export type HeroSeasonBand =
  | {
      readonly kind: "climatology";
      readonly points: readonly ClimatologyPoint[];
    }
  | {
      readonly kind: "monthly";
      readonly band: MonthlySeasonBand;
    };

export interface HeroEventOverlay {
  readonly event: HeroEventItem;
  readonly label: string;
  readonly ok: boolean;
  readonly n: number;
  readonly reason?: string;
  readonly points: readonly AnchoredEventPoint[];
}

export interface HeroTodaySummary {
  readonly valueText: string;
  readonly word?: string;
  readonly regime?: RegimeResult;
  readonly position?: PositionResult;
  readonly indicatorShortWord?: IndicatorShortWord;
  readonly fanVolatilityWord?: string;
}

export interface HeroRow {
  readonly id: HeroRowId;
  readonly label: string;
  readonly subLabel?: string;
  readonly kind: HeroRowKind;
  readonly points?: readonly DatePoint[];
  readonly candles?: readonly Ohlc[];
  readonly drawAs?: MonthlyDrawAs;
  readonly futurePoints?: readonly DatePoint[];
  readonly stlTrend?: readonly DatePoint[];
  readonly series?: readonly HeroSubSeries[];
  readonly fan?: FanBand | null;
  readonly fanMethod?: FanMethod;
  readonly fanInsufficient?: boolean;
  readonly indicators?: HeroIndicatorOverlay | null;
  readonly changePoints?: readonly HeroChangePoint[];
  readonly seasonBand?: HeroSeasonBand | null;
  readonly eventOverlay?: HeroEventOverlay | null;
  readonly marks?: readonly HeroMark[];
  readonly flags?: readonly HeroFlag[];
  readonly beyond?: readonly HeroBeyondItem[];
  readonly today: HeroTodaySummary;
  readonly relation?: string;
}

export interface HeroRegionInput {
  readonly prefCode: number;
  readonly prefName: string;
  readonly city: string;
  readonly watcherRegionKey: WatcherRegionKey;
  readonly watcherRegionLabel: string;
}

export interface BuildHeroRowsInput {
  readonly todayJst: string;
  readonly range: HeroRangeKey;
  readonly tf?: Tf;
  readonly stl?: boolean;
  readonly region?: HeroRegionInput;
  readonly weatherDays?: readonly WeatherDay[];
  readonly prefWeather?: NationalCityWeather | null;
  readonly usdjpy?: readonly Obs[];
  readonly us10y?: readonly Obs[];
  readonly jp10y?: readonly Obs[];
  readonly cotJpy?: readonly Obs[];
  readonly cabinetWatcher?: FetchResult<CabinetWatcherData> | null;
  readonly cpiItems?: FetchResult<CpiItemsData> | null;
  readonly mlitHousing?: FetchResult<MlitHousingData> | null;
  readonly decision?: BuildDecisionLinesResult | null;
}

export interface BuildHeroRowsResult {
  readonly axis: HeroAxis;
  readonly rows: readonly HeroRow[];
}

const FAILED_TEXT = "取得できませんでした";
const MIN_RELATION_ABS_R = 0.3;
const MAX_OVERLAY_POINTS = 260;
export const MAX_HERO_CHANGEPOINTS_PER_ROW = 3;

function pickVisibleChangePoints(
  allCps: readonly ChangePointDate[],
  axis: HeroAxis,
  seriesId?: "us10y" | "jp10y",
): HeroChangePoint[] {
  const inWindow = allCps.filter(
    (cp) => cp.date >= axis.from && cp.date <= axis.today,
  );
  if (inWindow.length === 0) return [];

  const ranked = [...inWindow].sort((a, b) => {
    const effDiff =
      Math.abs(b.meanAfter - b.meanBefore) -
      Math.abs(a.meanAfter - a.meanBefore);
    if (Math.abs(effDiff) > 1e-12) return effDiff;
    return a.date.localeCompare(b.date);
  });

  return ranked
    .slice(0, MAX_HERO_CHANGEPOINTS_PER_ROW)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((cp) => ({
      date: cp.date,
      direction: cp.direction,
      meanBefore: cp.meanBefore,
      meanAfter: cp.meanAfter,
      ...(seriesId ? { seriesId } : {}),
    }));
}

function mergeRatesChangePoints(
  usCps: readonly ChangePointDate[],
  usPoints: readonly DatePoint[],
  jpCps: readonly ChangePointDate[],
  jpPoints: readonly DatePoint[],
  axis: HeroAxis,
): HeroChangePoint[] {
  const usSd = Math.max(
    1e-9,
    standardize(usPoints.map((p) => p.value)).sd || 1,
  );
  const jpSd = Math.max(
    1e-9,
    standardize(jpPoints.map((p) => p.value)).sd || 1,
  );

  const candidates: { cp: HeroChangePoint; normEffect: number }[] = [];
  for (const cp of usCps) {
    if (cp.date < axis.from || cp.date > axis.today) continue;
    candidates.push({
      cp: {
        date: cp.date,
        direction: cp.direction,
        meanBefore: cp.meanBefore,
        meanAfter: cp.meanAfter,
        seriesId: "us10y",
      },
      normEffect: Math.abs(cp.meanAfter - cp.meanBefore) / usSd,
    });
  }
  for (const cp of jpCps) {
    if (cp.date < axis.from || cp.date > axis.today) continue;
    candidates.push({
      cp: {
        date: cp.date,
        direction: cp.direction,
        meanBefore: cp.meanBefore,
        meanAfter: cp.meanAfter,
        seriesId: "jp10y",
      },
      normEffect: Math.abs(cp.meanAfter - cp.meanBefore) / jpSd,
    });
  }

  if (candidates.length === 0) return [];
  candidates.sort((a, b) => {
    const diff = b.normEffect - a.normEffect;
    if (Math.abs(diff) > 1e-12) return diff;
    return a.cp.date.localeCompare(b.cp.date);
  });

  return candidates
    .slice(0, MAX_HERO_CHANGEPOINTS_PER_ROW)
    .map((item) => item.cp)
    .sort((a, b) => a.date.localeCompare(b.date));
}

function fanVolatilityShortWord(
  state: "larger" | "smaller" | "normal" | undefined,
): string | undefined {
  if (state === "larger") return "いまは普段より揺れが大きい";
  if (state === "smaller") return "いまは普段より揺れが小さい";
  return undefined;
}

function thinOverlaySeries<T extends { readonly date: string }>(
  items: readonly T[],
  maxPoints: number = MAX_OVERLAY_POINTS,
): T[] {
  if (items.length <= maxPoints) return [...items];
  const step = Math.ceil(items.length / maxPoints);
  const out: T[] = [];
  for (let i = 0; i < items.length; i += step) {
    out.push(items[i]);
  }
  const last = items[items.length - 1];
  if (out[out.length - 1]?.date !== last.date) {
    out.push(last);
  }
  return out;
}

function latestContiguousSegment(
  points: readonly DatePoint[],
  maxGapDays: number,
): DatePoint[] {
  if (points.length <= 1) return [...points];
  let start = points.length - 1;
  while (start > 0) {
    const gap = diffDays(points[start - 1].date, points[start].date);
    if (gap > maxGapDays) break;
    start -= 1;
  }
  return points.slice(start);
}

function buildIndicatorOverlay(params: {
  readonly allCloses: readonly DatePoint[];
  readonly tf: Tf;
  readonly kind: "pct" | "diff";
  readonly axis: HeroAxis;
}): {
  readonly overlay: HeroIndicatorOverlay | null;
  readonly shortWord: IndicatorShortWord | null;
} {
  const { allCloses, tf, kind, axis } = params;
  if (allCloses.length === 0) {
    return { overlay: null, shortWord: null };
  }

  const win5y = rangeWindow("5y", axis.today);
  const closes5y = clipToWindow(allCloses, win5y.from, axis.today);
  const summarySource =
    tf === "y" || closes5y.length < 25 ? allCloses : closes5y;
  const levelSource = tf === "y" || closes5y.length < 11 ? allCloses : closes5y;

  const { short, long } = DEFAULT_MA_PERIODS[tf];
  const pair = smaPair(allCloses, short, long);
  const bbAll = bollinger(allCloses, 20, 2);

  const visibleBb: HeroBollingerPoint[] = [];
  for (const pt of bbAll) {
    if (pt.date < axis.from || pt.date > axis.today) continue;
    if (pt.upper === null || pt.lower === null) continue;
    visibleBb.push({ date: pt.date, upper: pt.upper, lower: pt.lower });
  }

  const visibleShort: DatePoint[] = [];
  const visibleLong: DatePoint[] = [];
  for (const pt of pair) {
    if (pt.date < axis.from || pt.date > axis.today) continue;
    if (pt.short !== null) {
      visibleShort.push({ date: pt.date, value: pt.short });
    }
    if (pt.long !== null) {
      visibleLong.push({ date: pt.date, value: pt.long });
    }
  }

  const summary = indicatorSummary(summarySource, tf, kind);
  const levels = keyLevels(levelSource, { kind, top: 2 });

  const hasAny =
    visibleBb.length >= 2 ||
    visibleShort.length >= 2 ||
    visibleLong.length >= 2 ||
    levels.length > 0;

  return {
    overlay: hasAny
      ? {
          bollinger: thinOverlaySeries(visibleBb),
          maShort: thinOverlaySeries(visibleShort),
          maLong: thinOverlaySeries(visibleLong),
          levels,
        }
      : null,
    shortWord: summary.shortWord,
  };
}

const monthlyCalendarDaysCache = new Map<string, readonly CalendarDay[]>();

function getMonthlyCalendarDays(
  year: number,
  month: number,
): readonly CalendarDay[] {
  const key = `${year}-${month}`;
  const cached = monthlyCalendarDaysCache.get(key);
  if (cached) return cached;
  const days = buildMonthlyCalendar(year, month).days;
  monthlyCalendarDaysCache.set(key, days);
  return days;
}

function enumerateYearMonths(
  from: string,
  to: string,
): { year: number; month: number }[] {
  const fy = Number(from.slice(0, 4));
  const fm = Number(from.slice(5, 7));
  const ty = Number(to.slice(0, 4));
  const tm = Number(to.slice(5, 7));
  const out: { year: number; month: number }[] = [];
  let y = fy;
  let m = fm;
  while (y < ty || (y === ty && m <= tm)) {
    out.push({ year: y, month: m });
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return out;
}

function formatMonthDay(iso: string): string {
  const m = Number(iso.slice(5, 7));
  const d = Number(iso.slice(8, 10));
  return `${m}/${d}`;
}

function formatSigned(value: number, digits: number, suffix = ""): string {
  const rounded = Number(value.toFixed(digits));
  const absText = Math.abs(rounded).toFixed(digits);
  if (rounded > 0) return `+${absText}${suffix}`;
  if (rounded < 0) return `−${absText}${suffix}`;
  return `${absText}${suffix}`;
}

function barFanToFanBand(bf: BarFan, todayJst: string): FanBand {
  return {
    kind: bf.kind,
    anchorDate: bf.anchorDate,
    anchorValue: bf.anchorValue,
    gapDays: Math.max(0, diffDays(bf.anchorDate, todayJst)),
    n: bf.n,
    points: bf.points.map((p) => ({
      date: p.date,
      horizonDays: Math.max(1, diffDays(todayJst, p.date)),
      p05: p.p05,
      p25: p.p25,
      p50: p.p50,
      p75: p.p75,
      p95: p.p95,
    })),
  };
}

function cleanSortedObs(obs: readonly Obs[] | undefined): DatePoint[] {
  if (!obs || obs.length === 0) return [];
  const byDate = new Map<string, number>();
  for (const o of obs) {
    if (!Number.isFinite(o.value)) continue;
    byDate.set(o.date, o.value);
  }
  return Array.from(byDate.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, value]) => ({ date, value }));
}

function pickCpiCarPoints(
  cpiRes: FetchResult<CpiItemsData> | null | undefined,
): DatePoint[] {
  if (!cpiRes || !cpiRes.ok) return [];
  const auto = cpiRes.data.items.find((it) => it.id === "automobiles");
  if (!auto) return [];
  return auto.base2020.n >= auto.base2025.n
    ? [...auto.base2020.points]
    : [...auto.base2025.points];
}

type RelationSeriesKey = "usdjpy" | "us10y" | "jp10y" | "cot-jpy" | "weather";

interface RelationMatch {
  readonly text: string;
  readonly absR: number;
}

function computeRelations(params: {
  readonly todayJst: string;
  readonly city: string;
  readonly usdjpy: readonly DatePoint[];
  readonly us10y: readonly DatePoint[];
  readonly jp10y: readonly DatePoint[];
  readonly cotJpy: readonly DatePoint[];
  readonly temp: readonly DatePoint[];
}): Partial<Record<RelationSeriesKey, RelationMatch>> {
  const win5y = rangeWindow("5y", params.todayJst);

  const specs: {
    id: RelationSeriesKey;
    label: string;
    input: CorrelationSeriesInput;
  }[] = [
    {
      id: "usdjpy",
      label: "ドル円",
      input: {
        id: "usdjpy",
        frequency: "daily",
        levels: clipToWindow(params.usdjpy, win5y.from, win5y.to),
        kind: "pct",
        scale: 1,
      },
    },
    {
      id: "us10y",
      label: "米国10年債",
      input: {
        id: "us10y",
        frequency: "daily",
        levels: clipToWindow(params.us10y, win5y.from, win5y.to),
        kind: "diff",
        scale: 100,
      },
    },
    {
      id: "jp10y",
      label: "日本10年債",
      input: {
        id: "jp10y",
        frequency: "daily",
        levels: clipToWindow(params.jp10y, win5y.from, win5y.to),
        kind: "diff",
        scale: 100,
      },
    },
    {
      id: "cot-jpy",
      label: "CFTC投機筋の円",
      input: {
        id: "cot-jpy",
        frequency: "weekly",
        levels: clipToWindow(params.cotJpy, win5y.from, win5y.to),
        kind: "diff",
        scale: 1,
      },
    },
    {
      id: "weather",
      label: `${params.city}の気温`,
      input: {
        id: "weather",
        frequency: "daily",
        levels: clipToWindow(params.temp, win5y.from, win5y.to),
        kind: "diff",
        scale: 1,
      },
    },
  ];

  const matrix = correlationMatrix(specs.map((s) => s.input));
  const relations: Partial<Record<RelationSeriesKey, RelationMatch>> = {};

  for (let i = 0; i < specs.length; i++) {
    let bestJ = -1;
    let bestAbsR = -1;
    let bestR = 0;

    for (let j = 0; j < specs.length; j++) {
      if (i === j) continue;
      // 金利行内で米10年債と日10年債が統合されたため、金利同士の内部相関より他行との関係を優先する
      if (
        (specs[i].id === "us10y" && specs[j].id === "jp10y") ||
        (specs[i].id === "jp10y" && specs[j].id === "us10y")
      ) {
        continue;
      }
      const cell = matrix[i]?.[j];
      if (!cell || cell.r === null || !cell.significant) continue;
      const absR = Math.abs(cell.r);
      if (absR < MIN_RELATION_ABS_R) continue;
      if (absR > bestAbsR) {
        bestAbsR = absR;
        bestJ = j;
        bestR = cell.r;
      }
    }

    if (bestJ >= 0) {
      const partnerLabel = specs[bestJ].label;
      const relWord = formatCorrelationRelation(bestR);
      if (relWord !== "ほぼ関係なし") {
        relations[specs[i].id] = {
          text: `${partnerLabel}と${relWord}`,
          absR: bestAbsR,
        };
      }
    }
  }

  return relations;
}

function buildWeatherRow(params: {
  readonly axis: HeroAxis;
  readonly city: string;
  readonly weatherDays: readonly WeatherDay[];
  readonly prefWeather: NationalCityWeather | null;
  readonly relation?: string;
}): HeroRow {
  const { axis, city, weatherDays, prefWeather, relation } = params;
  const tf = axis.tf;

  const allTemps: DatePoint[] = weatherDays
    .filter((d) => d.tempMean !== null && Number.isFinite(d.tempMean))
    .map((d) => ({ date: d.date, value: d.tempMean as number }))
    .sort((a, b) => a.date.localeCompare(b.date));

  const aggregatedTemps = tf === "d" ? allTemps : aggregateMean(allTemps, tf);
  const visiblePoints = clipToWindow(aggregatedTemps, axis.from, axis.today);
  const contiguousTemps = latestContiguousSegment(
    allTemps.filter((p) => p.date <= axis.today),
    45,
  );
  const indicatorTemps =
    tf === "d" ? contiguousTemps : aggregateMean(contiguousTemps, tf);
  const weatherIndicators = buildIndicatorOverlay({
    allCloses: indicatorTemps,
    tf,
    kind: "diff",
    axis,
  });
  const weatherAllCps = memoizedChangePoints({
    id: `weather-${city}`,
    points: contiguousTemps,
    frequency: "daily",
    todayJst: axis.today,
  });
  const weatherChangePoints = pickVisibleChangePoints(weatherAllCps, axis);
  const dailyClimPoints = climatologyBand(weatherDays, axis.today, axis);
  const climPoints =
    tf === "d"
      ? dailyClimPoints
      : aggregateClimatologyBand(dailyClimPoints, tf);
  const hasClimatology = climPoints.some((c) => c.p50 !== null);

  const forecastPoints: DatePoint[] = [];
  if (prefWeather) {
    const forecastDays = [prefWeather.today, prefWeather.tomorrow].filter(
      (d): d is NonNullable<typeof d> => d !== undefined,
    );
    for (const day of forecastDays) {
      if (day.date < axis.today || day.date > axis.to) continue;
      if (
        day.min !== undefined &&
        day.max !== undefined &&
        Number.isFinite(day.min) &&
        Number.isFinite(day.max)
      ) {
        forecastPoints.push({
          date: day.date,
          value: (day.min + day.max) / 2,
        });
      }
    }
  }

  let valueText = FAILED_TEXT;
  let refTemp: number | null = null;
  let refDate: string = axis.today;

  if (prefWeather) {
    const { min, max } = prefWeather.today;
    if (min !== undefined && max !== undefined) {
      valueText = `${min}〜${max}℃`;
      refTemp = (min + max) / 2;
      refDate = prefWeather.today.date;
    } else if (max !== undefined) {
      valueText = `最高${max}℃`;
    } else if (min !== undefined) {
      valueText = `最低${min}℃`;
    }
  }

  if (refTemp === null && visiblePoints.length > 0) {
    const latest = visiblePoints[visiblePoints.length - 1];
    if (valueText === FAILED_TEXT) {
      valueText = `${latest.value.toFixed(1)}℃`;
    }
    refTemp = latest.value;
    refDate = latest.date;
  }

  let word: string | undefined;
  let position: PositionResult | undefined;

  if (refTemp !== null) {
    const climToday = dailyClimPoints.find((c) => c.date === refDate);
    if (climToday && climToday.p25 !== null && climToday.p75 !== null) {
      if (refTemp > climToday.p75) {
        word = "平年より高め";
      } else if (refTemp < climToday.p25) {
        word = "平年より低め";
      } else {
        word = "平年並み";
      }
    }
    const posSample =
      tf === "d"
        ? visiblePoints
        : clipToWindow(
            aggregatedTemps,
            rangeWindow("5y", axis.today).from,
            axis.today,
          );
    const pos = positionWord(
      refTemp,
      posSample.map((p) => p.value),
    );
    if (pos) {
      position = pos;
    }
  }

  return {
    id: "weather",
    label: `${city}の気温`,
    kind: "line",
    points: visiblePoints,
    futurePoints: forecastPoints.length > 0 ? forecastPoints : undefined,
    ...(weatherIndicators.overlay
      ? { indicators: weatherIndicators.overlay }
      : {}),
    ...(weatherChangePoints.length > 0
      ? { changePoints: weatherChangePoints }
      : {}),
    seasonBand: hasClimatology
      ? { kind: "climatology", points: climPoints }
      : null,
    today: {
      valueText,
      ...(word ? { word } : {}),
      ...(position ? { position } : {}),
      ...(weatherIndicators.shortWord
        ? { indicatorShortWord: weatherIndicators.shortWord }
        : {}),
    },
    ...(relation ? { relation } : {}),
  };
}

function buildCalendarData(axis: HeroAxis): {
  marks: HeroMark[];
  todayText: string;
} {
  const days: CalendarDay[] = [];
  for (const { year, month } of enumerateYearMonths(axis.from, axis.to)) {
    for (const day of getMonthlyCalendarDays(year, month)) {
      if (day.date >= axis.from && day.date <= axis.to) {
        days.push(day);
      }
    }
  }

  const marks: HeroMark[] = [];

  // 吉日：大安・一粒万倍日・天赦日（未来も含む）
  for (const day of days) {
    const labels: string[] = [];
    if (day.luckyLabels.includes("天赦日")) labels.push("天赦日");
    if (day.luckyLabels.includes("一粒万倍日")) labels.push("一粒万倍日");
    if (day.rokuyo === "大安") labels.push("大安");
    if (labels.length > 0) {
      marks.push({
        date: day.date,
        label: labels.join("・"),
        kind: "lucky",
        tone: "good",
      });
    }
  }

  // 凶日：仏滅・赤口は除き、既存の暦で避ける判定のある土用（間日を除く）のみを期間として出す
  let doyouStart: string | null = null;
  let doyouPrev: string | null = null;
  for (const day of days) {
    const isBadDoyou = day.inDoyou && !day.isMabi;
    if (isBadDoyou) {
      if (doyouStart === null) doyouStart = day.date;
      doyouPrev = day.date;
    } else if (doyouStart !== null && doyouPrev !== null) {
      marks.push({
        date: doyouStart,
        endDate: doyouPrev,
        label: "土用",
        kind: "doyou",
        tone: "bad",
      });
      doyouStart = null;
      doyouPrev = null;
    }
  }
  if (doyouStart !== null && doyouPrev !== null) {
    marks.push({
      date: doyouStart,
      endDate: doyouPrev,
      label: "土用",
      kind: "doyou",
      tone: "bad",
    });
  }

  marks.sort((a, b) => a.date.localeCompare(b.date));

  const todayEntry = days.find((d) => d.date === axis.today);
  const todayParts: string[] = [];
  if (todayEntry) {
    if (todayEntry.rokuyo) todayParts.push(todayEntry.rokuyo);
    for (const l of todayEntry.luckyLabels) todayParts.push(l);
    if (todayEntry.inDoyou) {
      todayParts.push(todayEntry.isMabi ? "土用間日" : "土用");
    }
  }

  return {
    marks,
    todayText: todayParts.length > 0 ? todayParts.join("・") : "—",
  };
}

function buildAstroData(axis: HeroAxis): {
  marks: HeroMark[];
  todayText: string | null;
} {
  const marks: HeroMark[] = [];

  const { newMoon, fullMoon } = moonPhaseDays(axis.from, axis.to);
  for (const date of newMoon) {
    marks.push({ date, label: "新月", kind: "newMoon", tone: "neutral" });
  }
  for (const date of fullMoon) {
    marks.push({ date, label: "満月", kind: "fullMoon", tone: "neutral" });
  }

  const startY = Number(axis.from.slice(0, 4));
  const endY = Number(axis.to.slice(0, 4));
  for (let y = startY; y <= endY; y++) {
    for (const term of solarTermsForYear(y)) {
      if (!term.changesMonth) continue;
      const date = term.atJst.slice(0, 10);
      if (date >= axis.from && date <= axis.to) {
        marks.push({
          date,
          label: term.name,
          kind: "setsuiri",
          tone: "neutral",
        });
      }
    }
  }

  const retroPeriods = mercuryRetrogradePeriods(axis.from, axis.to);
  for (const p of retroPeriods) {
    marks.push({
      date: p.start,
      endDate: p.end,
      label: "水星逆行",
      kind: "mercuryRetro",
      tone: "neutral",
    });
  }

  const eclipses = eclipseDays(axis.from, axis.to);
  for (const e of eclipses) {
    marks.push({
      date: e.date,
      label: e.label,
      kind: "eclipse",
      tone: "neutral",
    });
  }

  marks.sort((a, b) => a.date.localeCompare(b.date));

  const todayHits: string[] = [];
  if (newMoon.has(axis.today)) todayHits.push("新月");
  if (fullMoon.has(axis.today)) todayHits.push("満月");
  for (const m of marks) {
    if (m.kind === "setsuiri" && m.date === axis.today) {
      todayHits.push(m.label);
    }
    if (m.kind === "eclipse" && m.date === axis.today) {
      todayHits.push(m.label);
    }
    if (
      m.kind === "mercuryRetro" &&
      m.date <= axis.today &&
      (m.endDate ?? m.date) >= axis.today
    ) {
      todayHits.push("水星逆行中");
    }
  }

  let todayText: string | null = null;
  if (todayHits.length > 0) {
    todayText = todayHits.join("・");
  } else {
    const nextMark = marks.find((m) => m.date > axis.today);
    if (nextMark) {
      todayText = `次は${formatMonthDay(nextMark.date)} ${nextMark.label}`;
    }
  }

  return { marks, todayText };
}

function buildMarketSubSeries(params: {
  readonly id: "us10y" | "jp10y";
  readonly shortLabel: string;
  readonly label: string;
  readonly kind: "pct" | "diff";
  readonly allPoints: readonly DatePoint[];
  readonly axis: HeroAxis;
  readonly formatValue: (v: number) => string;
  readonly relation?: string;
}): HeroSubSeries {
  const {
    id,
    shortLabel,
    label,
    kind,
    allPoints,
    axis,
    formatValue,
    relation,
  } = params;
  const tf = axis.tf;

  const upToToday = allPoints.filter((p) => p.date <= axis.today);
  const win5y = rangeWindow("5y", axis.today);

  let visiblePoints: DatePoint[];
  let candles: Ohlc[] | undefined;
  let fan: FanBand | null;
  let fanMethod: FanMethod | undefined;
  let fanVolatilityWord: string | undefined;
  let latest: DatePoint | null;
  let pos: PositionResult | null;
  let regime: RegimeResult | null;
  let indicatorCloses: readonly DatePoint[];

  if (tf === "d") {
    visiblePoints = clipToWindow(upToToday, axis.from, axis.today);
    // 日足もローソク足で描く（前日終値を始値にした終値ベースの OHLC）
    candles = clipToWindow(
      aggregateOhlc(upToToday, "d"),
      axis.from,
      axis.today,
    );
    const points5y = clipToWindow(upToToday, win5y.from, win5y.to);
    const selectedDaily = selectDailyFan({
      id,
      points: upToToday,
      kind,
      horizonDays: axis.futureDays,
      todayJst: axis.today,
    });
    fan = selectedDaily.fan;
    fanMethod = selectedDaily.method;
    fanVolatilityWord = fanVolatilityShortWord(selectedDaily.comparison?.state);
    latest = upToToday.length > 0 ? upToToday[upToToday.length - 1] : null;
    pos = latest
      ? positionWord(
          latest.value,
          points5y.map((p) => p.value),
        )
      : null;
    regime = regimeWords(points5y, kind);
    indicatorCloses = upToToday;
  } else {
    const allBars = aggregateOhlc(upToToday, tf);
    const allCloses: DatePoint[] = allBars.map((b) => ({
      date: b.date,
      value: b.close,
    }));
    const visibleBars = clipToWindow(allBars, axis.from, axis.today);
    candles = visibleBars;
    visiblePoints = visibleBars.map((b) => ({ date: b.date, value: b.close }));
    const closes5y = clipToWindow(allCloses, win5y.from, win5y.to);
    const bf = barFan({
      closes: allCloses,
      kind,
      tf,
      todayJst: axis.today,
    });
    fan = bf ? barFanToFanBand(bf, axis.today) : null;
    latest = allCloses.length > 0 ? allCloses[allCloses.length - 1] : null;
    pos = latest
      ? positionWord(
          latest.value,
          closes5y.map((p) => p.value),
        )
      : null;
    regime = regimeWords(allCloses, kind);
    indicatorCloses = allCloses;
  }

  const subIndicators = buildIndicatorOverlay({
    allCloses: indicatorCloses,
    tf,
    kind,
    axis,
  });

  const fanInsufficient = latest !== null && fan === null;

  const wordParts: string[] = [];
  if (pos) wordParts.push(pos.word);
  if (regime) wordParts.push(regime.text);

  return {
    id,
    shortLabel,
    label,
    points: visiblePoints,
    ...(candles ? { candles } : {}),
    fan,
    ...(fanMethod ? { fanMethod } : {}),
    ...(fanInsufficient ? { fanInsufficient: true } : {}),
    ...(subIndicators.overlay ? { indicators: subIndicators.overlay } : {}),
    today: {
      valueText: latest ? formatValue(latest.value) : FAILED_TEXT,
      ...(wordParts.length > 0 ? { word: wordParts.join("・") } : {}),
      ...(pos ? { position: pos } : {}),
      ...(regime ? { regime } : {}),
      ...(subIndicators.shortWord
        ? { indicatorShortWord: subIndicators.shortWord }
        : {}),
      ...(fanVolatilityWord ? { fanVolatilityWord } : {}),
    },
    ...(relation ? { relation } : {}),
  };
}

function buildRatesRow(params: {
  readonly us10yPoints: readonly DatePoint[];
  readonly jp10yPoints: readonly DatePoint[];
  readonly axis: HeroAxis;
  readonly us10yRelation?: RelationMatch;
  readonly jp10yRelation?: RelationMatch;
}): HeroRow {
  const { us10yPoints, jp10yPoints, axis, us10yRelation, jp10yRelation } =
    params;

  const usSeries = buildMarketSubSeries({
    id: "us10y",
    shortLabel: "米",
    label: "米国10年債",
    kind: "diff",
    allPoints: us10yPoints,
    axis,
    formatValue: (v) => `${v.toFixed(2)}%`,
    relation: us10yRelation?.text,
  });

  const jpSeries = buildMarketSubSeries({
    id: "jp10y",
    shortLabel: "日",
    label: "日本10年債",
    kind: "diff",
    allPoints: jp10yPoints,
    axis,
    formatValue: (v) => `${v.toFixed(2)}%`,
    relation: jp10yRelation?.text,
  });

  const strongestRelation = (() => {
    if (us10yRelation && jp10yRelation) {
      return us10yRelation.absR >= jp10yRelation.absR
        ? us10yRelation.text
        : jp10yRelation.text;
    }
    return us10yRelation?.text ?? jp10yRelation?.text;
  })();

  const bothFailed =
    usSeries.today.valueText === FAILED_TEXT &&
    jpSeries.today.valueText === FAILED_TEXT;

  const usCps = memoizedChangePoints({
    id: "us10y",
    points: us10yPoints,
    frequency: "daily",
    todayJst: axis.today,
  });
  const jpCps = memoizedChangePoints({
    id: "jp10y",
    points: jp10yPoints,
    frequency: "daily",
    todayJst: axis.today,
  });
  const ratesChangePoints = mergeRatesChangePoints(
    usCps,
    us10yPoints,
    jpCps,
    jp10yPoints,
    axis,
  );

  return {
    id: "rates",
    label: "金利",
    kind: "rates",
    series: [usSeries, jpSeries],
    ...(ratesChangePoints.length > 0
      ? { changePoints: ratesChangePoints }
      : {}),
    today: {
      valueText: bothFailed
        ? FAILED_TEXT
        : `米 ${usSeries.today.valueText} / 日 ${jpSeries.today.valueText}`,
    },
    ...(strongestRelation ? { relation: strongestRelation } : {}),
  };
}

function buildMarketRow(params: {
  readonly id: "usdjpy" | "cot-jpy";
  readonly label: string;
  readonly kind: "pct" | "diff";
  readonly frequency: "daily" | "weekly";
  readonly allPoints: readonly DatePoint[];
  readonly axis: HeroAxis;
  readonly formatValue: (v: number) => string;
  readonly relation?: string;
  readonly includeEventOverlay?: boolean;
}): HeroRow {
  const {
    id,
    label,
    kind,
    frequency,
    allPoints,
    axis,
    formatValue,
    relation,
    includeEventOverlay = false,
  } = params;
  const tf = axis.tf;

  const upToToday = allPoints.filter((p) => p.date <= axis.today);
  const win5y = rangeWindow("5y", axis.today);

  let visiblePoints: DatePoint[];
  let candles: Ohlc[] | undefined;
  let fan: FanBand | null;
  let fanMethod: FanMethod | undefined;
  let fanVolatilityWord: string | undefined;
  let latest: DatePoint | null;
  let pos: PositionResult | null;
  let regime: RegimeResult | null;
  let indicatorCloses: readonly DatePoint[];
  let indicatorTf: Tf;
  const points5yDaily = clipToWindow(upToToday, win5y.from, win5y.to);

  if (tf === "d") {
    visiblePoints = clipToWindow(upToToday, axis.from, axis.today);
    // 日次の市場系列（ドル円）は日足もローソク足で描く。週次の CFTC円は点のまま
    if (frequency === "daily") {
      candles = clipToWindow(
        aggregateOhlc(upToToday, "d"),
        axis.from,
        axis.today,
      );
    }
    if (id === "usdjpy") {
      const selectedDaily = selectDailyFan({
        id,
        points: upToToday,
        kind,
        horizonDays: axis.futureDays,
        todayJst: axis.today,
      });
      fan = selectedDaily.fan;
      fanMethod = selectedDaily.method;
      fanVolatilityWord = fanVolatilityShortWord(
        selectedDaily.comparison?.state,
      );
    } else {
      fan = buildFanBand({
        points: upToToday,
        kind,
        horizonDays: axis.futureDays,
        lookbackYears: 5,
        todayJst: axis.today,
      });
    }
    latest = upToToday.length > 0 ? upToToday[upToToday.length - 1] : null;
    pos = latest
      ? positionWord(
          latest.value,
          points5yDaily.map((p) => p.value),
        )
      : null;
    regime = regimeWords(points5yDaily, kind);
    indicatorCloses = upToToday;
    indicatorTf = frequency === "weekly" ? "w" : "d";
  } else if (frequency === "daily") {
    const allBars = aggregateOhlc(upToToday, tf);
    const allCloses: DatePoint[] = allBars.map((b) => ({
      date: b.date,
      value: b.close,
    }));
    const visibleBars = clipToWindow(allBars, axis.from, axis.today);
    candles = visibleBars;
    visiblePoints = visibleBars.map((b) => ({ date: b.date, value: b.close }));
    const closes5y = clipToWindow(allCloses, win5y.from, win5y.to);
    const bf = barFan({
      closes: allCloses,
      kind,
      tf,
      todayJst: axis.today,
    });
    fan = bf ? barFanToFanBand(bf, axis.today) : null;
    latest = allCloses.length > 0 ? allCloses[allCloses.length - 1] : null;
    pos = latest
      ? positionWord(
          latest.value,
          closes5y.map((p) => p.value),
        )
      : null;
    regime = regimeWords(allCloses, kind);
    indicatorCloses = allCloses;
    indicatorTf = tf;
  } else {
    // 週次系列（CFTC円）：w はそのまま、m/y は終値集計
    const allCloses: DatePoint[] =
      tf === "w" ? upToToday : aggregateClose(upToToday, tf);
    visiblePoints = clipToWindow(allCloses, axis.from, axis.today);
    const closes5y = clipToWindow(allCloses, win5y.from, win5y.to);
    const bf = barFan({
      closes: allCloses,
      kind,
      tf,
      todayJst: axis.today,
    });
    fan = bf ? barFanToFanBand(bf, axis.today) : null;
    latest = allCloses.length > 0 ? allCloses[allCloses.length - 1] : null;
    pos = latest
      ? positionWord(
          latest.value,
          closes5y.map((p) => p.value),
        )
      : null;
    regime = regimeWords(allCloses, kind);
    indicatorCloses = allCloses;
    indicatorTf = tf;
  }

  const rowIndicators = buildIndicatorOverlay({
    allCloses: indicatorCloses,
    tf: indicatorTf,
    kind,
    axis,
  });

  const allCps = memoizedChangePoints({
    id,
    points: upToToday,
    frequency,
    todayJst: axis.today,
  });
  const rowChangePoints = pickVisibleChangePoints(allCps, axis);

  const fanInsufficient = latest !== null && fan === null;

  const wordParts: string[] = [];
  if (pos) wordParts.push(pos.word);
  if (regime) wordParts.push(regime.text);

  // イベント前後の平均線は日足のときだけ描く
  let eventOverlay: HeroEventOverlay | null = null;
  if (includeEventOverlay && tf === "d" && latest) {
    const futureEvents = findFutureEvents(axis.today, axis.futureDays);
    const nextEvent = futureEvents[0];
    if (nextEvent) {
      const pastDates = pastEventDates(nextEvent.type, win5y.from, axis.today);
      const avg = eventWindowAverage({
        points: points5yDaily,
        eventDates: pastDates,
        halfWindow: 10,
      });
      if (avg.ok) {
        const todayOffsetFromEvent = -businessDaysBetween(
          axis.today,
          nextEvent.date,
        );
        const anchored = anchorEventPath({
          avg,
          todayValue: latest.value,
          todayOffsetFromEvent,
          todayJst: axis.today,
          eventDate: nextEvent.date,
        });
        eventOverlay = {
          event: nextEvent,
          label: EVENT_AVG_LABEL,
          ok: true,
          n: avg.n,
          points: anchored,
        };
      } else {
        eventOverlay = {
          event: nextEvent,
          label: EVENT_AVG_LABEL,
          ok: false,
          n: avg.n,
          reason: avg.reason,
          points: [],
        };
      }
    }
  }

  return {
    id,
    label,
    kind: "line",
    points: visiblePoints,
    ...(candles ? { candles } : {}),
    fan,
    ...(fanMethod ? { fanMethod } : {}),
    ...(fanInsufficient ? { fanInsufficient: true } : {}),
    ...(rowIndicators.overlay ? { indicators: rowIndicators.overlay } : {}),
    ...(rowChangePoints.length > 0 ? { changePoints: rowChangePoints } : {}),
    ...(includeEventOverlay && tf === "d" ? { eventOverlay } : {}),
    today: {
      valueText: latest ? formatValue(latest.value) : FAILED_TEXT,
      ...(wordParts.length > 0 ? { word: wordParts.join("・") } : {}),
      ...(pos ? { position: pos } : {}),
      ...(regime ? { regime } : {}),
      ...(rowIndicators.shortWord
        ? { indicatorShortWord: rowIndicators.shortWord }
        : {}),
      ...(fanVolatilityWord ? { fanVolatilityWord } : {}),
    },
    ...(relation ? { relation } : {}),
  };
}

function monthlyConnectorToToday(
  latest: DatePoint | null,
  todayJst: string,
): DatePoint[] | undefined {
  if (!latest || latest.date >= todayJst) return undefined;
  return [
    { date: latest.date, value: latest.value },
    { date: todayJst, value: latest.value },
  ];
}

function shortHousingScopeLabel(label: string): string {
  if (label === "東京都" || label === "大阪府" || label === "愛知県") {
    return label.slice(0, -1);
  }
  if (label === "九州・沖縄地方") {
    return "九州・沖縄";
  }
  return label;
}

function buildMonthlyRows(params: {
  readonly axis: HeroAxis;
  readonly region: HeroRegionInput;
  readonly stl?: boolean;
  readonly cabinetWatcher?: FetchResult<CabinetWatcherData> | null;
  readonly cpiItems?: FetchResult<CpiItemsData> | null;
  readonly mlitHousing?: FetchResult<MlitHousingData> | null;
  readonly decision?: BuildDecisionLinesResult | null;
}): HeroRow[] {
  const {
    axis,
    region,
    stl = false,
    cabinetWatcher,
    cpiItems,
    mlitHousing,
    decision,
  } = params;
  const win5y = rangeWindow("5y", axis.today);
  // 3か月表示では月次の点が少ないため、過去の値域と左端接続用に常に最低過去13か月分を保持する。
  const from13m = addDays(axis.today, -396);
  const monthlyFrom = axis.from < from13m ? axis.from : from13m;

  const decisionLineById = new Map(
    (decision?.lines ?? []).map((l) => [l.id, l]),
  );

  // 1. 景況感（景気ウォッチャー地域DI）
  const watcherPair =
    cabinetWatcher && cabinetWatcher.ok
      ? watcherForRegion(cabinetWatcher.data, region.watcherRegionKey)
      : null;
  const watcherAll = watcherPair
    ? cleanSortedObs(watcherPair.current.points)
    : [];
  const watcherAgg = monthlyOnlyAggregate(watcherAll, axis.tf);
  const watcherVisible = clipToWindow(
    watcherAgg.points,
    monthlyFrom,
    axis.today,
  );
  const watcher5y = clipToWindow(watcherAgg.points, win5y.from, win5y.to);
  const watcherLatest =
    watcherAgg.points.length > 0
      ? watcherAgg.points[watcherAgg.points.length - 1]
      : null;
  const watcherPos = watcherLatest
    ? positionWord(
        watcherLatest.value,
        watcher5y.map((p) => p.value),
      )
    : null;
  const watcherBand =
    watcherAll.length > 0 ? monthlySeasonBand(watcherAll, axis, "diff") : null;
  const watcherWord =
    decisionLineById.get("business")?.short ?? watcherPos?.word;
  const watcherUpToToday = watcherAgg.points.filter(
    (p) => p.date <= axis.today,
  );
  const watcherOverlayResult =
    axis.tf === "m" || axis.tf === "y"
      ? buildIndicatorOverlay({
          allCloses: watcherUpToToday,
          tf: axis.tf,
          kind: "diff",
          axis,
        })
      : {
          overlay: null,
          shortWord:
            watcherUpToToday.length > 0
              ? indicatorSummary(
                  watcher5y.length >= 25 ? watcher5y : watcherUpToToday,
                  "m",
                  "diff",
                ).shortWord
              : null,
        };

  const watcherAllCps = memoizedChangePoints({
    id: `watcher-${region.watcherRegionKey}`,
    points: watcherAll,
    frequency: "monthly",
    todayJst: axis.today,
  });
  const watcherChangePoints = pickVisibleChangePoints(watcherAllCps, axis);
  const watcherStlTrend = (() => {
    if (!stl || watcherAll.length === 0) return undefined;
    const decomposed = memoizedStl({
      id: `watcher-${region.watcherRegionKey}`,
      points: watcherAll,
      todayJst: axis.today,
    });
    if (!decomposed) return undefined;
    const clipped = clipToWindow(decomposed.trend, monthlyFrom, axis.today);
    return clipped.length >= 2 ? clipped : undefined;
  })();

  const watcherRow: HeroRow = {
    id: "watcher",
    label: "景況感",
    subLabel: region.watcherRegionLabel,
    kind: "monthly",
    drawAs: watcherAgg.drawAs,
    points: watcherVisible,
    futurePoints: monthlyConnectorToToday(watcherLatest, axis.today),
    ...(watcherStlTrend ? { stlTrend: watcherStlTrend } : {}),
    ...(watcherOverlayResult.overlay
      ? { indicators: watcherOverlayResult.overlay }
      : {}),
    ...(watcherChangePoints.length > 0
      ? { changePoints: watcherChangePoints }
      : {}),
    seasonBand: watcherBand ? { kind: "monthly", band: watcherBand } : null,
    today: {
      valueText: watcherLatest
        ? `DI ${watcherLatest.value.toFixed(1)}`
        : FAILED_TEXT,
      ...(watcherWord ? { word: watcherWord } : {}),
      ...(watcherPos ? { position: watcherPos } : {}),
      ...(watcherOverlayResult.shortWord
        ? { indicatorShortWord: watcherOverlayResult.shortWord }
        : {}),
    },
  };

  // 2. 物価（CPI 自動車）
  const cpiAll = cleanSortedObs(pickCpiCarPoints(cpiItems));
  const cpiAgg = monthlyOnlyAggregate(cpiAll, axis.tf);
  const cpiVisible = clipToWindow(cpiAgg.points, monthlyFrom, axis.today);
  const cpiLatest =
    cpiAgg.points.length > 0 ? cpiAgg.points[cpiAgg.points.length - 1] : null;
  const cpiBand =
    cpiAll.length > 0 ? monthlySeasonBand(cpiAll, axis, "pct") : null;
  let cpiWord = decisionLineById.get("purchase")?.short;
  if (!cpiWord && cpiItems && cpiItems.ok) {
    const auto = cpiItems.data.items.find((it) => it.id === "automobiles");
    const yoy = auto?.yoyDistribution.latestYoyPct;
    if (yoy !== null && yoy !== undefined) {
      const rounded = Number(yoy.toFixed(1));
      if (rounded > 0)
        cpiWord = `前年より高い（${Math.abs(rounded).toFixed(1)}%）`;
      else if (rounded < 0)
        cpiWord = `前年より低い（${Math.abs(rounded).toFixed(1)}%）`;
      else cpiWord = "前年と同水準";
    }
  }

  const cpiUpToToday = cpiAgg.points.filter((p) => p.date <= axis.today);
  const cpiEffTf: Tf = axis.tf === "y" ? "y" : "m";
  const cpi5y = clipToWindow(cpiUpToToday, win5y.from, axis.today);
  const cpiShortWord =
    cpiUpToToday.length > 0
      ? indicatorSummary(
          cpiEffTf === "y" || cpi5y.length < 25 ? cpiUpToToday : cpi5y,
          cpiEffTf,
          "pct",
        ).shortWord
      : null;

  const cpiStlTrend = (() => {
    if (!stl || cpiAll.length === 0) return undefined;
    const decomposed = memoizedStl({
      id: "cpi-car",
      points: cpiAll,
      todayJst: axis.today,
    });
    if (!decomposed) return undefined;
    const clipped = clipToWindow(decomposed.trend, monthlyFrom, axis.today);
    return clipped.length >= 2 ? clipped : undefined;
  })();

  const cpiRow: HeroRow = {
    id: "cpi",
    label: "物価",
    subLabel: "自動車CPI",
    kind: "monthly",
    drawAs: cpiAgg.drawAs,
    points: cpiVisible,
    futurePoints: monthlyConnectorToToday(cpiLatest, axis.today),
    ...(cpiStlTrend ? { stlTrend: cpiStlTrend } : {}),
    seasonBand: cpiBand ? { kind: "monthly", band: cpiBand } : null,
    today: {
      valueText: cpiLatest ? cpiLatest.value.toFixed(1) : FAILED_TEXT,
      ...(cpiWord ? { word: cpiWord } : {}),
      ...(cpiShortWord ? { indicatorShortWord: cpiShortWord } : {}),
    },
  };

  // 3. マンション価格（不動産価格指数）
  const housingRes =
    mlitHousing && mlitHousing.ok
      ? housingForPref(mlitHousing.data, region.prefCode)
      : null;
  const housingLabel =
    housingRes?.label ??
    HOUSING_SCOPE_OF_PREF[region.prefCode]?.label ??
    "全国";
  const housingAll = housingRes ? cleanSortedObs(housingRes.condo.points) : [];
  const housingAgg = monthlyOnlyAggregate(housingAll, axis.tf);
  const housingVisible = clipToWindow(
    housingAgg.points,
    monthlyFrom,
    axis.today,
  );
  const housingLatest =
    housingAgg.points.length > 0
      ? housingAgg.points[housingAgg.points.length - 1]
      : null;
  const housingBand =
    housingAll.length > 0 ? monthlySeasonBand(housingAll, axis, "pct") : null;
  let housingWord = decisionLineById.get("estate")?.short;
  if (!housingWord && housingRes) {
    const yoy = housingRes.condo.yoy.latestYoyPct;
    if (yoy !== null) {
      const rounded = Number(yoy.toFixed(1));
      if (rounded > 0)
        housingWord = `前年より高い（${Math.abs(rounded).toFixed(1)}%）`;
      else if (rounded < 0)
        housingWord = `前年より低い（${Math.abs(rounded).toFixed(1)}%）`;
      else housingWord = "前年と同水準";
    }
  }

  const housingUpToToday = housingAgg.points.filter(
    (p) => p.date <= axis.today,
  );
  const housingEffTf: Tf = axis.tf === "y" ? "y" : "m";
  const housing5y = clipToWindow(housingUpToToday, win5y.from, axis.today);
  const housingShortWord =
    housingUpToToday.length > 0
      ? indicatorSummary(
          housingEffTf === "y" || housing5y.length < 25
            ? housingUpToToday
            : housing5y,
          housingEffTf,
          "pct",
        ).shortWord
      : null;

  const housingStlTrend = (() => {
    if (!stl || housingAll.length === 0) return undefined;
    const decomposed = memoizedStl({
      id: `housing-${region.prefCode}`,
      points: housingAll,
      todayJst: axis.today,
    });
    if (!decomposed) return undefined;
    const clipped = clipToWindow(decomposed.trend, monthlyFrom, axis.today);
    return clipped.length >= 2 ? clipped : undefined;
  })();

  const housingRow: HeroRow = {
    id: "housing",
    label: "マンション",
    subLabel: shortHousingScopeLabel(housingLabel),
    kind: "monthly",
    drawAs: housingAgg.drawAs,
    points: housingVisible,
    futurePoints: monthlyConnectorToToday(housingLatest, axis.today),
    ...(housingStlTrend ? { stlTrend: housingStlTrend } : {}),
    seasonBand: housingBand ? { kind: "monthly", band: housingBand } : null,
    today: {
      valueText: housingLatest ? housingLatest.value.toFixed(1) : FAILED_TEXT,
      ...(housingWord ? { word: housingWord } : {}),
      ...(housingShortWord ? { indicatorShortWord: housingShortWord } : {}),
    },
  };

  return [watcherRow, cpiRow, housingRow];
}

function shortFlagSummary(flag: HeroFlag): string {
  const md = formatMonthDay(flag.date);
  if (flag.kind === "move") return `引越し ${md}`;
  if (flag.kind === "sq") return `SQ ${md}`;
  if (flag.kind === "yearEnd") return "年末";
  if (flag.kind === "deadline") return `申告 ${md}`;
  return flag.label;
}

function shortBeyondSummary(item: HeroBeyondItem): string {
  if (item.label.includes("確定申告")) {
    return `申告 ${formatMonthDay(item.date)}`;
  }
  if (item.label.includes("引越し")) {
    return `引越し ${formatMonthDay(item.date)}`;
  }
  return item.label;
}

function buildKoyomiEventsRow(axis: HeroAxis): HeroRow {
  const calendar = buildCalendarData(axis);
  const astro = buildAstroData(axis);

  const flags: HeroFlag[] = [];
  const beyond: HeroBeyondItem[] = [];

  // 1. SQ（今日〜軸の右端。範囲内に無ければ次の1件を beyond へ）
  let sqAddedInAxis = false;
  for (const { year, month } of enumerateYearMonths(axis.today, axis.to)) {
    const sq = sqForMonth(year, month, defaultIsHoliday);
    if (sq.sqDate < axis.today) continue;
    const days = diffDays(axis.today, sq.sqDate);
    const label = sq.major ? "メジャーSQ" : "SQ";
    if (sq.sqDate <= axis.to) {
      flags.push({
        date: sq.sqDate,
        label,
        kind: "sq",
        daysUntil: days,
        tone: "neutral",
      });
      sqAddedInAxis = true;
    } else if (!sqAddedInAxis) {
      beyond.push({
        date: sq.sqDate,
        label: `${label} ${formatMonthDay(sq.sqDate)}`,
        daysUntil: days,
        tone: "neutral",
      });
      sqAddedInAxis = true;
    }
  }

  // 2. 税の期限（公式に確認済みの確定申告）
  for (const d of VERIFIED_DEADLINES) {
    if (d.startDate >= axis.today) {
      const days = diffDays(axis.today, d.startDate);
      const label = `確定申告 ${formatMonthDay(d.startDate)}`;
      if (d.startDate <= axis.to) {
        flags.push({
          date: d.startDate,
          label,
          kind: "deadline",
          daysUntil: days,
          tone: "neutral",
        });
      } else {
        beyond.push({
          date: d.startDate,
          label,
          daysUntil: days,
          tone: "neutral",
        });
      }
    } else if (d.endDate >= axis.today) {
      const days = diffDays(axis.today, d.endDate);
      const label = `確定申告期限 ${formatMonthDay(d.endDate)}`;
      if (d.endDate <= axis.to) {
        flags.push({
          date: d.endDate,
          label,
          kind: "deadline",
          daysUntil: days,
          tone: "neutral",
        });
      } else {
        beyond.push({
          date: d.endDate,
          label,
          daysUntil: days,
          tone: "neutral",
        });
      }
    }
  }

  // 3. 年末 12/31
  const yearEndDate = `${axis.today.slice(0, 4)}-12-31`;
  if (yearEndDate >= axis.today) {
    const days = diffDays(axis.today, yearEndDate);
    if (yearEndDate <= axis.to) {
      flags.push({
        date: yearEndDate,
        label: "年末 12/31",
        kind: "yearEnd",
        daysUntil: days,
        tone: "neutral",
      });
    } else {
      beyond.push({
        date: yearEndDate,
        label: "年末 12/31",
        daysUntil: days,
        tone: "neutral",
      });
    }
  }

  // 4. 引越しの目安日（nextMoveDays）
  const moveDays = nextMoveDays(axis.today, 2);
  for (const m of moveDays) {
    const tags = [m.rokuyo, ...m.luckyLabels].filter(Boolean).slice(0, 2);
    const label =
      tags.length > 0 ? `引越しの目安（${tags.join("・")}）` : "引越しの目安";
    if (m.date <= axis.to) {
      flags.push({
        date: m.date,
        label,
        kind: "move",
        daysUntil: m.daysUntil,
        tone: "good",
      });
    } else {
      beyond.push({
        date: m.date,
        label: `${label} ${formatMonthDay(m.date)}`,
        daysUntil: m.daysUntil,
        tone: "good",
      });
    }
  }

  flags.sort((a, b) => a.date.localeCompare(b.date));
  beyond.sort((a, b) => a.daysUntil - b.daysUntil);

  const marks = [...calendar.marks, ...astro.marks].sort((a, b) =>
    a.date.localeCompare(b.date),
  );

  const todayHeader = astro.todayText
    ? `${calendar.todayText}・${astro.todayText}`
    : calendar.todayText;

  let nextScheduleText: string | undefined;
  const firstFlag = flags[0];
  if (firstFlag) {
    const short = shortFlagSummary(firstFlag);
    nextScheduleText =
      firstFlag.daysUntil === 0
        ? `本日：${short}`
        : `次：${short}（あと${firstFlag.daysUntil}日）`;
  } else if (beyond[0]) {
    const short = shortBeyondSummary(beyond[0]);
    nextScheduleText = `次：${short}（あと${beyond[0].daysUntil}日）`;
  }

  return {
    id: "koyomi-events",
    label: "暦と予定",
    kind: "koyomi-events",
    marks,
    flags,
    ...(beyond.length > 0 ? { beyond } : {}),
    today: {
      valueText: todayHeader,
      ...(nextScheduleText ? { word: nextScheduleText } : {}),
    },
  };
}

/**
 * 取得済みのデータを受け取り、「時間軸」画面の各行の描画用中立データを組み立てる。
 * 副作用なし・推測なし。
 */
export function buildHeroRows(input: BuildHeroRowsInput): BuildHeroRowsResult {
  const tf = input.tf ?? "d";
  const axis = buildAxis({ todayJst: input.todayJst, range: input.range, tf });
  const defaultWatcher = watcherRegionOfPref(DEFAULT_PREF_CODE);
  const region: HeroRegionInput = input.region ?? {
    prefCode: DEFAULT_PREF_CODE,
    prefName: "東京都",
    city: "東京",
    watcherRegionKey: defaultWatcher.key,
    watcherRegionLabel: defaultWatcher.label,
  };

  const weatherDays = input.weatherDays ?? [];
  const tempPoints: DatePoint[] = weatherDays
    .filter((d) => d.tempMean !== null && Number.isFinite(d.tempMean))
    .map((d) => ({ date: d.date, value: d.tempMean as number }))
    .sort((a, b) => a.date.localeCompare(b.date));

  const usdjpyPoints = cleanSortedObs(input.usdjpy);
  const us10yPoints = cleanSortedObs(input.us10y);
  const jp10yPoints = cleanSortedObs(input.jp10y);
  const cotJpyPoints = cleanSortedObs(input.cotJpy);

  const relations = computeRelations({
    todayJst: input.todayJst,
    city: region.city,
    usdjpy: usdjpyPoints,
    us10y: us10yPoints,
    jp10y: jp10yPoints,
    cotJpy: cotJpyPoints,
    temp: tempPoints,
  });

  const weatherRow = buildWeatherRow({
    axis,
    city: region.city,
    weatherDays,
    prefWeather: input.prefWeather ?? null,
    relation: relations.weather?.text,
  });

  const usdjpyRow = buildMarketRow({
    id: "usdjpy",
    label: "ドル円",
    kind: "pct",
    frequency: "daily",
    allPoints: usdjpyPoints,
    axis,
    formatValue: (v) => `${v.toFixed(2)}円`,
    relation: relations.usdjpy?.text,
    includeEventOverlay: true,
  });

  const koyomiEventsRow = buildKoyomiEventsRow(axis);

  const ratesRow = buildRatesRow({
    us10yPoints,
    jp10yPoints,
    axis,
    us10yRelation: relations.us10y,
    jp10yRelation: relations.jp10y,
  });

  const cotJpyRow = buildMarketRow({
    id: "cot-jpy",
    label: "CFTC投機筋の円",
    kind: "diff",
    frequency: "weekly",
    allPoints: cotJpyPoints,
    axis,
    formatValue: (v) => formatSigned(v, 1, "%"),
    relation: relations["cot-jpy"]?.text,
  });

  const monthlyRows = buildMonthlyRows({
    axis,
    region,
    stl: input.stl ?? false,
    cabinetWatcher: input.cabinetWatcher,
    cpiItems: input.cpiItems,
    mlitHousing: input.mlitHousing,
    decision: input.decision,
  });

  const rows: HeroRow[] = [
    weatherRow,
    usdjpyRow,
    koyomiEventsRow,
    ratesRow,
    cotJpyRow,
    ...monthlyRows,
  ];

  return { axis, rows };
}
