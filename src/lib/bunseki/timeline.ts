import { addDays } from "./anomalyRules";
import { SOURCE_INFO as WATCHER_SOURCE_INFO } from "./cabinetWatcher";
import type { Tf } from "./chart/timeframe";
import { SOURCE_INFO as CPI_SOURCE_INFO } from "./cpiItems";
import { SERIES } from "./marketSources";
import { SOURCE_INFO as MLIT_HOUSING_SOURCE_INFO } from "./mlitHousing";
import {
  WEATHER_HISTORY_SOURCE,
  type WeatherHistorySource,
} from "./weatherHistory";

export const BUNSEKI_RANGE_KEYS = ["3m", "1y", "5y"] as const;
export type BunsekiRangeKey = (typeof BUNSEKI_RANGE_KEYS)[number];
export const BUNSEKI_SERIES_ORDER = [
  "usdjpy",
  "us10y",
  "jp10y",
  "wti",
  "cot-vix",
  "cot-es",
  "cot-jpy",
  "cpanxw",
  "temp",
  "precip",
  "mansion-aichi",
  "watcher-tokai",
  "cpi-car",
] as const;
export type BunsekiSeriesId = (typeof BUNSEKI_SERIES_ORDER)[number];
const BUNSEKI_DEFAULT_RANGE: BunsekiRangeKey = "3m";
const BUNSEKI_DEFAULT_SELECTED: readonly BunsekiSeriesId[] = [
  "usdjpy",
  "us10y",
  "jp10y",
  "cpanxw",
  "temp",
];

function buildBunsekiHref(
  state: {
    range: BunsekiRangeKey;
    selected: readonly BunsekiSeriesId[];
    pref?: number;
    tf?: Tf;
    stl?: boolean;
  },
  hash = "",
): string {
  const parts: string[] = [];
  if (state.range !== BUNSEKI_DEFAULT_RANGE) parts.push(`range=${state.range}`);
  const sameDefault =
    state.selected.length === BUNSEKI_DEFAULT_SELECTED.length &&
    state.selected.every((v, i) => v === BUNSEKI_DEFAULT_SELECTED[i]);
  if (!sameDefault) parts.push(`s=${state.selected.join(",")}`);
  if (state.pref !== undefined) parts.push(`pref=${state.pref}`);
  if (state.tf && state.tf !== "d") parts.push(`tf=${state.tf}`);
  if (state.stl) parts.push("stl=1");
  return `/bunseki${parts.length ? `?${parts.join("&")}` : ""}${hash}`;
}

export const RANGES = {
  "3m": { label: "3か月", days: 92 },
  "1y": { label: "1年", days: 366 },
  "5y": { label: "5年", days: 1827 },
} as const;

export type RangeKey = keyof typeof RANGES;
export const DEFAULT_RANGE: RangeKey = BUNSEKI_DEFAULT_RANGE;

export type TimelineSeriesId = BunsekiSeriesId;

export type ChangeKind = "pct" | "diff" | "level";
export type SeriesFrequency = "daily" | "weekly" | "monthly";

export interface TimelineSeriesDef {
  readonly id: TimelineSeriesId;
  readonly label: string;
  readonly unit: string;
  readonly frequency: SeriesFrequency;
  readonly changeKind: ChangeKind;
  readonly changeScale: number;
  readonly changeUnit: string;
  readonly sourceName: string;
  readonly sourceUrl: string;
  readonly attribution: string;
}

const SERIES_BY_ID = Object.fromEntries(SERIES.map((s) => [s.id, s])) as Record<
  (typeof SERIES)[number]["id"],
  (typeof SERIES)[number]
>;

export const TIMELINE_SERIES: readonly TimelineSeriesDef[] = [
  {
    id: "usdjpy",
    label: SERIES_BY_ID["usdjpy"].shortLabel,
    unit: "円",
    frequency: "daily",
    changeKind: "pct",
    changeScale: 1,
    changeUnit: "%",
    sourceName: SERIES_BY_ID["usdjpy"].sourceName,
    sourceUrl: SERIES_BY_ID["usdjpy"].sourceUrl,
    attribution: SERIES_BY_ID["usdjpy"].attribution,
  },
  {
    id: "us10y",
    label: SERIES_BY_ID["us10y"].shortLabel,
    unit: "%",
    frequency: "daily",
    changeKind: "diff",
    changeScale: 100,
    changeUnit: "bp",
    sourceName: SERIES_BY_ID["us10y"].sourceName,
    sourceUrl: SERIES_BY_ID["us10y"].sourceUrl,
    attribution: SERIES_BY_ID["us10y"].attribution,
  },
  {
    id: "jp10y",
    label: SERIES_BY_ID["jp10y"].shortLabel,
    unit: "%",
    frequency: "daily",
    changeKind: "diff",
    changeScale: 100,
    changeUnit: "bp",
    sourceName: SERIES_BY_ID["jp10y"].sourceName,
    sourceUrl: SERIES_BY_ID["jp10y"].sourceUrl,
    attribution: SERIES_BY_ID["jp10y"].attribution,
  },
  {
    id: "wti",
    label: "原油（WTI）",
    unit: "ドル/バレル",
    frequency: "daily",
    changeKind: "pct",
    changeScale: 1,
    changeUnit: "%",
    sourceName: "米エネルギー情報局（EIA）WTI原油スポット価格（FRED経由）",
    sourceUrl: "https://www.eia.gov/dnav/pet/hist/RWTCD.htm",
    attribution:
      "Source: U.S. Energy Information Administration, via FRED（変化率・z スコアに加工して作成）",
  },
  {
    id: "cot-vix",
    label: SERIES_BY_ID["cot-vix"].shortLabel,
    unit: "%",
    frequency: "weekly",
    changeKind: "diff",
    changeScale: 1,
    changeUnit: "pt",
    sourceName: SERIES_BY_ID["cot-vix"].sourceName,
    sourceUrl: SERIES_BY_ID["cot-vix"].sourceUrl,
    attribution: SERIES_BY_ID["cot-vix"].attribution,
  },
  {
    id: "cot-es",
    label: SERIES_BY_ID["cot-es"].shortLabel,
    unit: "%",
    frequency: "weekly",
    changeKind: "diff",
    changeScale: 1,
    changeUnit: "pt",
    sourceName: SERIES_BY_ID["cot-es"].sourceName,
    sourceUrl: SERIES_BY_ID["cot-es"].sourceUrl,
    attribution: SERIES_BY_ID["cot-es"].attribution,
  },
  {
    id: "cot-jpy",
    label: SERIES_BY_ID["cot-jpy"].shortLabel,
    unit: "%",
    frequency: "weekly",
    changeKind: "diff",
    changeScale: 1,
    changeUnit: "pt",
    sourceName: SERIES_BY_ID["cot-jpy"].sourceName,
    sourceUrl: SERIES_BY_ID["cot-jpy"].sourceUrl,
    attribution: SERIES_BY_ID["cot-jpy"].attribution,
  },
  {
    id: "cpanxw",
    label: "CP-ANX-W",
    unit: "pt",
    frequency: "weekly",
    changeKind: "diff",
    changeScale: 1,
    changeUnit: "pt",
    sourceName: SERIES_BY_ID["cot-vix"].sourceName,
    sourceUrl: SERIES_BY_ID["cot-vix"].sourceUrl,
    attribution: SERIES_BY_ID["cot-vix"].attribution,
  },
  {
    id: "temp",
    label: "名古屋の平均気温",
    unit: "℃",
    frequency: "daily",
    changeKind: "diff",
    changeScale: 1,
    changeUnit: "℃",
    sourceName: WEATHER_HISTORY_SOURCE.name,
    sourceUrl: WEATHER_HISTORY_SOURCE.url,
    attribution: WEATHER_HISTORY_SOURCE.attribution,
  },
  {
    id: "precip",
    label: "名古屋の降水量",
    unit: "mm",
    frequency: "daily",
    changeKind: "level",
    changeScale: 1,
    changeUnit: "mm",
    sourceName: WEATHER_HISTORY_SOURCE.name,
    sourceUrl: WEATHER_HISTORY_SOURCE.url,
    attribution: WEATHER_HISTORY_SOURCE.attribution,
  },
  {
    id: "mansion-aichi",
    label: "愛知県 マンション価格指数",
    unit: "指数",
    frequency: "monthly",
    changeKind: "pct",
    changeScale: 1,
    changeUnit: "%",
    sourceName: MLIT_HOUSING_SOURCE_INFO.name,
    sourceUrl: MLIT_HOUSING_SOURCE_INFO.url,
    attribution: MLIT_HOUSING_SOURCE_INFO.note,
  },
  {
    id: "watcher-tokai",
    label: "景気ウォッチャー 東海DI",
    unit: "DI",
    frequency: "monthly",
    changeKind: "diff",
    changeScale: 1,
    changeUnit: "pt",
    sourceName: WATCHER_SOURCE_INFO.name,
    sourceUrl: WATCHER_SOURCE_INFO.url,
    attribution: WATCHER_SOURCE_INFO.note,
  },
  {
    id: "cpi-car",
    label: "CPI 自動車",
    unit: "指数",
    frequency: "monthly",
    changeKind: "pct",
    changeScale: 1,
    changeUnit: "%",
    sourceName: CPI_SOURCE_INFO.name,
    sourceUrl: CPI_SOURCE_INFO.url,
    attribution: CPI_SOURCE_INFO.note,
  },
];

const SERIES_ORDER: readonly TimelineSeriesId[] = BUNSEKI_SERIES_ORDER;
const VALID_SERIES_SET = new Set<string>(SERIES_ORDER);

export const DEFAULT_SELECTED: readonly TimelineSeriesId[] =
  BUNSEKI_DEFAULT_SELECTED;

/**
 * 縦軸に「期間の最初を100」ではなく z スコア（平均0・標準偏差1）を採る理由：
 * 気温・降水量・金利・建玉比率は 0 や負の値を取り得るため、起点に対する比率（起点=100）は
 * 0 除算や符号反転が起きて意味を持たない。z スコアであれば単位や符号の異なる系列を
 * 同じ縦軸上で相対的な振れ幅として重ねて比較できる。
 */
export const NORMALIZATION_NOTE =
  "気温・降水量・金利・建玉比率は 0 や負の値を取り得るため「期間の最初を100」とする比率表示は意味を持ちません。ここでは各系列を表示期間内の平均0・標準偏差1（zスコア）にそろえて重ねています。";

function firstParam(val: string | string[] | undefined): string | undefined {
  if (typeof val === "string") return val;
  if (Array.isArray(val) && val.length > 0) return val[0];
  return undefined;
}

function normalizeSelected(ids: Iterable<string>): TimelineSeriesId[] {
  const seen = new Set<TimelineSeriesId>();
  for (const raw of ids) {
    const trimmed = raw.trim();
    if (VALID_SERIES_SET.has(trimmed)) {
      seen.add(trimmed as TimelineSeriesId);
    }
  }
  const ordered = SERIES_ORDER.filter((id) => seen.has(id));
  return ordered.length > 0 ? ordered : [...DEFAULT_SELECTED];
}

export function parseTimelineQuery(
  sp: Record<string, string | string[] | undefined>,
): { range: RangeKey; selected: TimelineSeriesId[]; tf: Tf } {
  const rawRange = firstParam(sp.range);
  const range: RangeKey =
    rawRange && Object.prototype.hasOwnProperty.call(RANGES, rawRange)
      ? (rawRange as RangeKey)
      : DEFAULT_RANGE;

  const rawS = firstParam(sp.s);
  const selected = rawS
    ? normalizeSelected(rawS.split(","))
    : [...DEFAULT_SELECTED];

  const rawTf = firstParam(sp.tf)?.trim();
  const tf: Tf =
    rawTf === "d" || rawTf === "w" || rawTf === "m" || rawTf === "y"
      ? rawTf
      : "d";

  return { range, selected, tf };
}

export function parseStlQuery(
  sp: Record<string, string | string[] | undefined>,
): boolean {
  return firstParam(sp.stl)?.trim() === "1";
}

export interface RegionTimelineLabels {
  readonly city: string;
  readonly housingLabel: string;
  readonly watcherRegionLabel: string;
  readonly weatherSource?: WeatherHistorySource;
}

export function withRegionLabels(
  series: readonly TimelineSeriesDef[],
  labels: RegionTimelineLabels,
): TimelineSeriesDef[] {
  return series.map((def) => {
    if (def.id === "temp") {
      return {
        ...def,
        label: `${labels.city}の平均気温`,
        ...(labels.weatherSource
          ? {
              sourceName: labels.weatherSource.name,
              sourceUrl: labels.weatherSource.url,
              attribution: labels.weatherSource.attribution,
            }
          : {}),
      };
    }
    if (def.id === "precip") {
      return {
        ...def,
        label: `${labels.city}の降水量`,
        ...(labels.weatherSource
          ? {
              sourceName: labels.weatherSource.name,
              sourceUrl: labels.weatherSource.url,
              attribution: labels.weatherSource.attribution,
            }
          : {}),
      };
    }
    if (def.id === "mansion-aichi") {
      return {
        ...def,
        label: `${labels.housingLabel} マンション価格指数`,
      };
    }
    if (def.id === "watcher-tokai") {
      return {
        ...def,
        label: `景気ウォッチャー ${labels.watcherRegionLabel}DI`,
      };
    }
    return def;
  });
}

export function buildQueryHref(
  range: RangeKey,
  selected: readonly TimelineSeriesId[],
  pref?: number,
  tf?: Tf,
  stl?: boolean,
): string {
  const ordered = normalizeSelected(selected);
  return buildBunsekiHref(
    { range, selected: ordered, pref, tf, stl },
    "#timeline",
  );
}

export function toggleSeriesHref(
  state: {
    range: RangeKey;
    selected: readonly TimelineSeriesId[];
    pref?: number;
    tf?: Tf;
    stl?: boolean;
  },
  id: TimelineSeriesId,
): string {
  const current = normalizeSelected(state.selected);
  const exists = current.includes(id);
  if (exists) {
    if (current.length <= 1) {
      return buildQueryHref(
        state.range,
        current,
        state.pref,
        state.tf,
        state.stl,
      );
    }
    return buildQueryHref(
      state.range,
      current.filter((item) => item !== id),
      state.pref,
      state.tf,
      state.stl,
    );
  }
  return buildQueryHref(
    state.range,
    [...current, id],
    state.pref,
    state.tf,
    state.stl,
  );
}

export function rangeWindow(
  range: RangeKey,
  today: string,
): { from: string; to: string } {
  return {
    from: addDays(today, -RANGES[range].days),
    to: today,
  };
}

export function clipToWindow<T extends { readonly date: string }>(
  points: readonly T[],
  from: string,
  to: string,
): T[] {
  return points.filter((p) => p.date >= from && p.date <= to);
}

export function zScores(
  points: readonly { readonly date: string; readonly value: number }[],
): { date: string; z: number }[] {
  if (points.length < 2) return [];
  let sum = 0;
  for (const p of points) {
    sum += p.value;
  }
  const mean = sum / points.length;

  let sqSum = 0;
  for (const p of points) {
    const d = p.value - mean;
    sqSum += d * d;
  }
  const sd = Math.sqrt(sqSum / points.length);
  if (sd === 0 || !Number.isFinite(sd)) return [];

  return points.map((p) => ({
    date: p.date,
    z: (p.value - mean) / sd,
  }));
}
