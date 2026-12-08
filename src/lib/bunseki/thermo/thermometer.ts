import type { DatePoint } from "../correlation";
import { percentileOf } from "../decisionStats";
import { pca1 } from "./pca";

export const THERMO_MIN_MONTHS = 36;
export const THERMO_MAX_MONTHS = 60;
export const THERMO_MIN_SERIES = 4;
export const THERMO_INSUFFICIENT_LABEL = "例が少ない";
export const THERMO_NOTE =
  "過去5年の中での位置の目安です。将来を示すものではありません";

export type ThermoSeriesId =
  | "usdjpy"
  | "us10y"
  | "jp10y"
  | "cot-jpy"
  | "watcher"
  | "cpi-car"
  | "housing";

export type ThermoTransform = "level" | "yoy";
export type ThermoWord = "冷えている" | "ふつう" | "熱い";

export interface ThermometerInput {
  /** 基準日（YYYY-MM-DD）。指定時は当日以前の完全な月までを使う */
  readonly todayJst?: string;
  readonly usdjpy?: readonly DatePoint[];
  readonly us10y?: readonly DatePoint[];
  readonly jp10y?: readonly DatePoint[];
  readonly cotJpy?: readonly DatePoint[];
  readonly watcher?: readonly DatePoint[];
  readonly watcherRegionLabel?: string;
  readonly cpiCar?: readonly DatePoint[];
  readonly housing?: readonly DatePoint[];
  readonly housingRegionLabel?: string;
  /** 対象窓の最大月数（既定 60） */
  readonly maxMonths?: number;
  /** 最低必要月数（既定 36） */
  readonly minMonths?: number;
}

export interface ThermoScorePoint {
  readonly month: string /* YYYY-MM */;
  readonly score: number;
}

export interface ThermoLatest {
  readonly month: string /* YYYY-MM */;
  readonly score: number;
  readonly percentile: number;
  readonly word: ThermoWord;
  /** 0〜1（液面の高さ＝percentile / 100） */
  readonly level: number;
}

export interface ThermoContributor {
  readonly id: ThermoSeriesId;
  readonly label: string;
  readonly phrase: string;
  readonly contribution: number;
}

export interface ThermoLoading {
  readonly id: ThermoSeriesId;
  readonly label: string;
  readonly loading: number;
  readonly z: number;
}

export interface ThermoSeriesMeta {
  readonly id: ThermoSeriesId;
  readonly label: string;
  readonly source: string;
  readonly transform: ThermoTransform;
}

export interface ThermoDroppedSeries {
  readonly id: ThermoSeriesId;
  readonly label: string;
  readonly reason: string;
}

export interface ThermoLimitingSeries {
  readonly id: ThermoSeriesId;
  readonly label: string;
  readonly lastMonth: string /* YYYY-MM */;
}

export interface ThermometerResult {
  readonly ok: true;
  readonly scoreHistory: readonly ThermoScorePoint[];
  readonly latest: ThermoLatest;
  readonly contributors: readonly ThermoContributor[];
  readonly loadings: readonly ThermoLoading[];
  readonly explained: number;
  readonly series: readonly ThermoSeriesMeta[];
  readonly period: { readonly from: string; readonly to: string };
  readonly nMonths: number;
  readonly dropped: readonly ThermoDroppedSeries[];
  /** 共通期間の終端を決めている（最終月がいちばん古い）使用系列 */
  readonly limitingSeries: ThermoLimitingSeries;
  /** limitingSeries 以外の使用系列がすべて揃っている最新月（YYYY-MM） */
  readonly latestOtherMonth: string /* YYYY-MM */;
  readonly note: string;
}

interface SeriesCandidate {
  readonly id: ThermoSeriesId;
  readonly label: string;
  readonly plainName: string;
  readonly source: string;
  readonly transform: ThermoTransform;
  readonly points: readonly DatePoint[] | undefined;
}

function isLastDayOfMonth(isoDate: string): boolean {
  const year = Number(isoDate.slice(0, 4));
  const month = Number(isoDate.slice(5, 7));
  const day = Number(isoDate.slice(8, 10));
  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    !Number.isInteger(day) ||
    month < 1 ||
    month > 12
  ) {
    return false;
  }
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return day === lastDay;
}

function maxCompleteMonthFor(todayJst: string): string {
  const year = Number(todayJst.slice(0, 4));
  const month = Number(todayJst.slice(5, 7));
  if (isLastDayOfMonth(todayJst)) {
    return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}`;
  }
  if (month === 1) {
    return `${String(year - 1).padStart(4, "0")}-12`;
  }
  return `${String(year).padStart(4, "0")}-${String(month - 1).padStart(2, "0")}`;
}

/**
 * 日次・週次・月次の観測列を各月（YYYY-MM）の最終観測値へ集約する。
 */
export function toMonthlyEndOfMonth(
  points: readonly DatePoint[] | undefined,
  todayJst?: string,
): Map<string, number> {
  const out = new Map<string, number>();
  if (!points || points.length === 0) return out;

  const valid: DatePoint[] = [];
  for (const p of points) {
    if (!Number.isFinite(p.value)) continue;
    if (todayJst && p.date > todayJst) continue;
    if (p.date.length < 7) continue;
    valid.push(p);
  }
  valid.sort((a, b) => a.date.localeCompare(b.date));

  for (const p of valid) {
    const ym = p.date.slice(0, 7);
    out.set(ym, p.value);
  }
  return out;
}

/**
 * 月次水準（YYYY-MM → 値）を前年同月比（%）へ変換する。
 */
export function toMonthlyYoy(
  monthlyLevels: ReadonlyMap<string, number>,
): Map<string, number> {
  const out = new Map<string, number>();
  const months = Array.from(monthlyLevels.keys()).sort((a, b) =>
    a.localeCompare(b),
  );
  for (const ym of months) {
    const year = Number(ym.slice(0, 4));
    const mo = ym.slice(5, 7);
    const prevYm = `${String(year - 1).padStart(4, "0")}-${mo}`;
    const prev = monthlyLevels.get(prevYm);
    const curr = monthlyLevels.get(ym);
    if (prev === undefined || curr === undefined || prev === 0) continue;
    const pct = ((curr - prev) / prev) * 100;
    if (Number.isFinite(pct)) {
      out.set(ym, pct);
    }
  }
  return out;
}

function filterUpToMonth(
  monthly: ReadonlyMap<string, number>,
  maxMonth: string | null,
): Map<string, number> {
  if (!maxMonth) return new Map(monthly);
  const out = new Map<string, number>();
  for (const [ym, val] of monthly.entries()) {
    if (ym <= maxMonth) {
      out.set(ym, val);
    }
  }
  return out;
}

function intersectMonths(
  maps: readonly ReadonlyMap<string, number>[],
): string[] {
  if (maps.length === 0) return [];
  const base = Array.from(maps[0].keys());
  const common: string[] = [];
  for (const ym of base) {
    let ok = true;
    for (let i = 1; i < maps.length; i++) {
      if (!maps[i].has(ym)) {
        ok = false;
        break;
      }
    }
    if (ok) common.push(ym);
  }
  common.sort((a, b) => a.localeCompare(b));
  return common;
}

function classifyThermoWord(percentile: number): ThermoWord {
  if (percentile <= 20) return "冷えている";
  if (percentile >= 80) return "熱い";
  return "ふつう";
}

function formatContributorPhrase(plainName: string, z: number): string {
  if (Math.abs(z) <= 0.5) {
    return `${plainName}は普段並み`;
  }
  if (z > 0.5) {
    return `${plainName}が高め`;
  }
  return `${plainName}が低め`;
}

function maxMonthOf(monthly: ReadonlyMap<string, number>): string {
  let latest = "";
  for (const ym of monthly.keys()) {
    if (ym > latest) latest = ym;
  }
  return latest;
}

interface ActiveSeries {
  readonly spec: SeriesCandidate;
  readonly monthly: Map<string, number>;
}

/**
 * 7つの経済系列から月次 PCA（第1主成分）で「全体の温度計」を計算する。
 * - 日次・週次は各月の最終観測値、物価とマンション価格は前年同月比（%）、他は水準
 * - 直近 60 か月で全系列がそろう月だけを使用（リストワイズ）
 * - 欠けた系列は除外して計算（4系列未満、またはそろう月が 36 未満なら null）
 */
export function buildThermometer(
  input: ThermometerInput,
): ThermometerResult | null {
  const maxMonths = input.maxMonths ?? THERMO_MAX_MONTHS;
  const minMonths = input.minMonths ?? THERMO_MIN_MONTHS;
  if (
    !Number.isInteger(maxMonths) ||
    !Number.isInteger(minMonths) ||
    minMonths < 2 ||
    maxMonths < minMonths
  ) {
    return null;
  }

  const maxComplete = input.todayJst
    ? maxCompleteMonthFor(input.todayJst)
    : null;

  const watcherLabel = input.watcherRegionLabel
    ? `景況感（${input.watcherRegionLabel}）`
    : "景況感";
  const housingLabel = input.housingRegionLabel
    ? `マンション価格（${input.housingRegionLabel}）`
    : "マンション価格";

  const candidates: readonly SeriesCandidate[] = [
    {
      id: "usdjpy",
      label: "ドル円",
      plainName: "ドル円",
      source: "FRB H.10",
      transform: "level",
      points: input.usdjpy,
    },
    {
      id: "us10y",
      label: "米10年債",
      plainName: "米金利",
      source: "FRB H.15",
      transform: "level",
      points: input.us10y,
    },
    {
      id: "jp10y",
      label: "日本10年債",
      plainName: "日本金利",
      source: "財務省",
      transform: "level",
      points: input.jp10y,
    },
    {
      id: "cot-jpy",
      label: "CFTC円",
      plainName: "CFTC円",
      source: "CFTC TFF",
      transform: "level",
      points: input.cotJpy,
    },
    {
      id: "watcher",
      label: watcherLabel,
      plainName: "景況感",
      source: "内閣府 景気ウォッチャー調査",
      transform: "level",
      points: input.watcher,
    },
    {
      id: "cpi-car",
      label: "物価（自動車CPI）",
      plainName: "物価",
      source: "総務省 消費者物価指数",
      transform: "yoy",
      points: input.cpiCar,
    },
    {
      id: "housing",
      label: housingLabel,
      plainName: "マンション価格",
      source: "国土交通省 不動産価格指数",
      transform: "yoy",
      points: input.housing,
    },
  ];

  const dropped: ThermoDroppedSeries[] = [];
  let active: ActiveSeries[] = [];

  for (const spec of candidates) {
    const rawMonthly = toMonthlyEndOfMonth(spec.points, input.todayJst);
    const transformed =
      spec.transform === "yoy" ? toMonthlyYoy(rawMonthly) : rawMonthly;
    const bounded = filterUpToMonth(transformed, maxComplete);

    if (bounded.size === 0) {
      dropped.push({
        id: spec.id,
        label: spec.label,
        reason: rawMonthly.size === 0 ? "未取得" : "前年同月比の期間不足",
      });
      continue;
    }

    active.push({ spec, monthly: bounded });
  }

  if (active.length < THERMO_MIN_SERIES) {
    return null;
  }

  // If intersection falls below minMonths because individual series are shorter than minMonths,
  // drop those short series and re-check.
  let commonMonths = intersectMonths(active.map((a) => a.monthly)).slice(
    -maxMonths,
  );
  if (commonMonths.length < minMonths) {
    const kept: ActiveSeries[] = [];
    for (const item of active) {
      if (item.monthly.size < minMonths) {
        dropped.push({
          id: item.spec.id,
          label: item.spec.label,
          reason: "期間不足",
        });
      } else {
        kept.push(item);
      }
    }
    if (kept.length !== active.length) {
      active = kept;
      if (active.length < THERMO_MIN_SERIES) {
        return null;
      }
      commonMonths = intersectMonths(active.map((a) => a.monthly)).slice(
        -maxMonths,
      );
    }
  }

  if (commonMonths.length < minMonths) {
    return null;
  }

  // Standardize each active series over commonMonths (mean 0, sd 1).
  // Drop any constant series (sd === 0) and re-evaluate intersection if needed.
  let zColumns: number[][] = [];
  while (active.length >= THERMO_MIN_SERIES) {
    const tCount = commonMonths.length;
    if (tCount < minMonths) return null;

    const zeroVarIds = new Set<ThermoSeriesId>();
    const nextZCols: number[][] = [];

    for (const item of active) {
      const vals = commonMonths.map((ym) => item.monthly.get(ym)!);
      let sum = 0;
      for (const v of vals) sum += v;
      const mean = sum / tCount;
      let sqSum = 0;
      for (const v of vals) {
        const d = v - mean;
        sqSum += d * d;
      }
      const sd = Math.sqrt(sqSum / tCount);
      if (sd === 0 || !Number.isFinite(sd)) {
        zeroVarIds.add(item.spec.id);
      } else {
        nextZCols.push(vals.map((v) => (v - mean) / sd));
      }
    }

    if (zeroVarIds.size === 0) {
      zColumns = nextZCols;
      break;
    }

    const remaining: ActiveSeries[] = [];
    for (const item of active) {
      if (zeroVarIds.has(item.spec.id)) {
        dropped.push({
          id: item.spec.id,
          label: item.spec.label,
          reason: "変動なし",
        });
      } else {
        remaining.push(item);
      }
    }
    active = remaining;
    if (active.length < THERMO_MIN_SERIES) {
      return null;
    }
    commonMonths = intersectMonths(active.map((a) => a.monthly)).slice(
      -maxMonths,
    );
  }

  const tCount = commonMonths.length;
  const pCount = active.length;
  if (pCount < THERMO_MIN_SERIES || tCount < minMonths) {
    return null;
  }

  // Transpose zColumns (p x T) into zMatrix (T x p)
  const zMatrix: number[][] = Array.from({ length: tCount }, (_, t) => {
    const row = new Array<number>(pCount);
    for (let j = 0; j < pCount; j++) {
      row[j] = zColumns[j][t];
    }
    return row;
  });

  const watcherIdx = active.findIndex((a) => a.spec.id === "watcher");
  const pca = pca1(zMatrix, {
    anchorIndex: watcherIdx >= 0 ? watcherIdx : undefined,
  });
  if (!pca) return null;

  const scoreHistory: ThermoScorePoint[] = commonMonths.map((month, t) => ({
    month,
    score: pca.scores[t],
  }));

  const latestIdx = tCount - 1;
  const latestMonth = commonMonths[latestIdx];
  const latestScore = pca.scores[latestIdx];
  const pct = percentileOf(latestScore, pca.scores);
  if (!pct) return null;

  const word = classifyThermoWord(pct.percentile);
  const level = Math.max(0, Math.min(1, pct.percentile / 100));

  const loadings: ThermoLoading[] = active.map((item, j) => ({
    id: item.spec.id,
    label: item.spec.label,
    loading: pca.loadings[j],
    z: zMatrix[latestIdx][j],
  }));

  const contributorCandidates = active.map((item, j) => {
    const z = zMatrix[latestIdx][j];
    const loading = pca.loadings[j];
    return {
      order: j,
      id: item.spec.id,
      label: item.spec.label,
      phrase: formatContributorPhrase(item.spec.plainName, z),
      contribution: loading * z,
    };
  });

  contributorCandidates.sort((a, b) => {
    const diff = Math.abs(b.contribution) - Math.abs(a.contribution);
    if (Math.abs(diff) > 1e-12) return diff;
    return a.order - b.order;
  });

  const contributors: ThermoContributor[] = contributorCandidates
    .slice(0, 2)
    .map(({ id, label, phrase, contribution }) => ({
      id,
      label,
      phrase,
      contribution,
    }));

  const series: ThermoSeriesMeta[] = active.map((item) => ({
    id: item.spec.id,
    label: item.spec.label,
    source: item.spec.source,
    transform: item.spec.transform,
  }));

  const seriesLastMonths = active.map((item, order) => ({
    order,
    id: item.spec.id,
    label: item.spec.label,
    lastMonth: maxMonthOf(item.monthly),
  }));
  seriesLastMonths.sort((a, b) => {
    const cmp = a.lastMonth.localeCompare(b.lastMonth);
    if (cmp !== 0) return cmp;
    return a.order - b.order;
  });
  const limitingEntry = seriesLastMonths[0];
  const limitingSeries: ThermoLimitingSeries = {
    id: limitingEntry.id,
    label: limitingEntry.label,
    lastMonth: limitingEntry.lastMonth,
  };
  const latestOtherMonth =
    seriesLastMonths.length > 1
      ? seriesLastMonths[1].lastMonth
      : limitingEntry.lastMonth;

  return {
    ok: true,
    scoreHistory,
    latest: {
      month: latestMonth,
      score: latestScore,
      percentile: pct.percentile,
      word,
      level,
    },
    contributors,
    loadings,
    explained: pca.explained,
    series,
    period: {
      from: commonMonths[0],
      to: latestMonth,
    },
    nMonths: tCount,
    dropped,
    limitingSeries,
    latestOtherMonth,
    note: THERMO_NOTE,
  };
}
