import { addDays } from "../anomalyRules";
import type { DatePoint } from "../correlation";
import { cleanSortedPoints } from "../datePoints";
import { percentileOf } from "../decisionStats";
import { RANGES } from "../timeline";

export type CrowdSeriesId = "cot-jpy" | "watcher";
export type CrowdSide = "上" | "下";

export interface CrowdMoodInput {
  readonly cot?: readonly DatePoint[];
  readonly watcher?: readonly DatePoint[];
  readonly todayJst?: string;
  readonly windowYears?: number;
  readonly tailPct?: number;
}

export interface CrowdMoodItem {
  readonly id: CrowdSeriesId;
  readonly label: string;
  readonly side: CrowdSide;
  readonly percentile: number;
  readonly word: string;
}

export interface CrowdMoodResult {
  readonly active: boolean;
  readonly items: readonly CrowdMoodItem[];
  readonly text: string | null;
}

const DEFAULT_WINDOW_YEARS = 5;
const DEFAULT_TAIL_PCT = 10;

/*
  todayJst より後を落とす版。正規化そのものは `../datePoints` の 1 つに寄せた
  （2026-12-14。同じ処理が 3 か所に写されていた）。

  **切るのは正規化の「あと」。**先に filter で新しい配列を作ると、
  datePoints 側の記憶（鍵は配列そのもの）が毎回外れる。日付だけで切るので
  順序は変わらず、同じ日付の重複も正規化の時点で潰れている。
*/
function cleanSortedPointsUntil(
  points: readonly DatePoint[] | undefined,
  todayJst?: string,
): DatePoint[] {
  if (!points || points.length === 0) return [];
  const sorted = cleanSortedPoints(points);
  return todayJst ? sorted.filter((p) => p.date <= todayJst) : sorted;
}

function windowDaysFor(windowYears: number): number {
  return windowYears === 5
    ? RANGES["5y"].days
    : Math.max(1, Math.round(windowYears * 365.25));
}

function evaluateCrowdSeries(params: {
  readonly id: CrowdSeriesId;
  readonly label: string;
  readonly points: readonly DatePoint[] | undefined;
  readonly todayJst?: string;
  readonly windowYears: number;
  readonly tailPct: number;
}): CrowdMoodItem | null {
  const sorted = cleanSortedPointsUntil(params.points, params.todayJst);
  if (sorted.length === 0) return null;

  const latest = sorted[sorted.length - 1];
  const fromDate = addDays(latest.date, -windowDaysFor(params.windowYears));
  const sample = sorted
    .filter((p) => p.date >= fromDate && p.date <= latest.date)
    .map((p) => p.value);

  const pct = percentileOf(latest.value, sample);
  if (!pct) return null;

  if (pct.percentile >= 100 - params.tailPct) {
    const rankPct = Math.max(1, Math.round(100 - pct.percentile));
    return {
      id: params.id,
      label: params.label,
      side: "上",
      percentile: pct.percentile,
      word: `${params.label}：${params.windowYears}年で上位${rankPct}%（上寄り）`,
    };
  }

  if (pct.percentile <= params.tailPct) {
    const rankPct = Math.max(1, Math.round(pct.percentile));
    return {
      id: params.id,
      label: params.label,
      side: "下",
      percentile: pct.percentile,
      word: `${params.label}：${params.windowYears}年で下位${rankPct}%（下寄り）`,
    };
  }

  return null;
}

/**
 * CFTC 円の建玉と景況感（景気ウォッチャー）が、
 * 過去5年分布の上位10%以上または下位10%以下の極端な位置にあるかを判定する。
 * 端にないときは active: false, text: null。
 */
export function crowdMood(input: CrowdMoodInput): CrowdMoodResult {
  const windowYears = input.windowYears ?? DEFAULT_WINDOW_YEARS;
  const tailPct = input.tailPct ?? DEFAULT_TAIL_PCT;

  if (
    !Number.isFinite(windowYears) ||
    windowYears <= 0 ||
    !Number.isFinite(tailPct) ||
    tailPct <= 0 ||
    tailPct >= 50
  ) {
    return { active: false, items: [], text: null };
  }

  const items: CrowdMoodItem[] = [];

  const cotItem = evaluateCrowdSeries({
    id: "cot-jpy",
    label: "CFTC円の建玉",
    points: input.cot,
    todayJst: input.todayJst,
    windowYears,
    tailPct,
  });
  if (cotItem) items.push(cotItem);

  const watcherItem = evaluateCrowdSeries({
    id: "watcher",
    label: "景況感",
    points: input.watcher,
    todayJst: input.todayJst,
    windowYears,
    tailPct,
  });
  if (watcherItem) items.push(watcherItem);

  if (items.length === 0) {
    return { active: false, items: [], text: null };
  }

  return {
    active: true,
    items,
    text: `みんなが同じ向きに寄っている（${items.map((it) => it.word).join("／")}）`,
  };
}
