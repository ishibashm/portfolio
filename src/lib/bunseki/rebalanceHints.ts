import { sellInMay, sqWeek, turnOfMonth, yearEndRally } from "./anomalyRules";
import type { DatePoint } from "./correlation";
import {
  rollingChangeStats,
  daysUntil,
  type RollingChangeStats,
} from "./decisionStats";
import type { FetchResult, Obs } from "./marketTypes";
import { clipToWindow, rangeWindow } from "./timeline";

export const REVIEW_DATES_NOTE =
  "半年区切り（6月末・12月末）や年1回区切り（12月末）は、一般的な運用の習慣としての区切りで、公的な期限ではありません。";

export const NOTABLE_TOP_PERCENT_THRESHOLD = 25;
export const DEFAULT_ROLLING_WINDOW_OBS = 20;

export interface ReviewDateRef {
  readonly label: string;
  readonly date: string;
  readonly daysUntil: number;
}

export interface ReviewDatesResult {
  readonly nextHalfYear: ReviewDateRef;
  readonly nextYearEnd: ReviewDateRef;
  readonly note: string;
}

/**
 * 資産の見直し区切りの例として、次の6月末・12月末（半年）と次の12月末（年1回）までの日数を返す。
 */
export function nextReviewDates(todayJst: string): ReviewDatesResult {
  const year = Number(todayJst.slice(0, 4));
  const juneEnd = `${year}-06-30`;
  const decEnd = `${year}-12-31`;

  const nextHalfYearDate = todayJst <= juneEnd ? juneEnd : decEnd;
  const nextHalfYearLabel =
    nextHalfYearDate === juneEnd
      ? "6月末（半年区切り）"
      : "12月末（半年区切り）";

  return {
    nextHalfYear: {
      label: nextHalfYearLabel,
      date: nextHalfYearDate,
      daysUntil: daysUntil(todayJst, nextHalfYearDate),
    },
    nextYearEnd: {
      label: "12月末（年1回区切り）",
      date: decEnd,
      daysUntil: daysUntil(todayJst, decEnd),
    },
    note: REVIEW_DATES_NOTE,
  };
}

export type MoveHintSeriesId =
  | "usdjpy"
  | "us10y"
  | "jp10y"
  | "cpanxw"
  | "cot-jpy";

export interface RecentMoveHintsInput {
  readonly todayJst: string;
  readonly usdjpy: FetchResult<readonly Obs[]>;
  readonly us10y: FetchResult<readonly Obs[]>;
  readonly jp10y: FetchResult<readonly Obs[]>;
  readonly cpanxw?: FetchResult<readonly Obs[]>;
  readonly cotJpy?: FetchResult<readonly Obs[]>;
  readonly windowObs?: number;
  readonly notableThresholdPct?: number;
}

export interface MoveHintItem {
  readonly id: MoveHintSeriesId;
  readonly label: string;
  readonly obsUnit: "営業日" | "週";
  readonly stats: RollingChangeStats;
  readonly topPercentRounded: number;
  readonly notable: boolean;
  readonly text: string;
}

export interface RecentMoveHintsResult {
  readonly all: readonly MoveHintItem[];
  readonly notable: readonly MoveHintItem[];
  readonly summaryText: string;
  readonly availableCount: number;
}

function evaluateMoveHint(
  id: MoveHintSeriesId,
  label: string,
  obsUnit: "営業日" | "週",
  kind: "pct" | "diff",
  points: readonly DatePoint[],
  from: string,
  to: string,
  windowObs: number,
  thresholdPct: number,
): MoveHintItem | null {
  const clipped = clipToWindow(points, from, to);
  const stats = rollingChangeStats(clipped, windowObs, kind);
  if (!stats) return null;

  const topPercentRounded = Math.max(1, Math.round(stats.topPercent));
  const notable = stats.topPercent <= thresholdPct;
  const text = `直近${windowObs}${obsUnit}の${label}の動きは、過去5年の中で上位${topPercentRounded}%の大きさ（n=${stats.n}）`;

  return {
    id,
    label,
    obsUnit,
    stats,
    topPercentRounded,
    notable,
    text,
  };
}

/**
 * ドル円・米10年債・日本10年債・CP-ANX-W（または円先物COT）の直近20観測の変化の大きさが
 * 過去5年のローリング窓の分布でどの位置にあるかを計算し、上位25%以内を「目立つ動き」として返す。
 */
export function recentMoveHints(
  input: RecentMoveHintsInput,
): RecentMoveHintsResult {
  const windowObs = input.windowObs ?? DEFAULT_ROLLING_WINDOW_OBS;
  const threshold = input.notableThresholdPct ?? NOTABLE_TOP_PERCENT_THRESHOLD;
  const win = rangeWindow("5y", input.todayJst);

  const specs: {
    id: MoveHintSeriesId;
    label: string;
    obsUnit: "営業日" | "週";
    kind: "pct" | "diff";
    res: FetchResult<readonly Obs[]> | undefined;
  }[] = [
    {
      id: "usdjpy",
      label: "ドル円",
      obsUnit: "営業日",
      kind: "pct",
      res: input.usdjpy,
    },
    {
      id: "us10y",
      label: "米10年債",
      obsUnit: "営業日",
      kind: "diff",
      res: input.us10y,
    },
    {
      id: "jp10y",
      label: "日本10年債",
      obsUnit: "営業日",
      kind: "diff",
      res: input.jp10y,
    },
  ];

  // 4本目は CP-ANX-W が有効ならそれを、なければ円先物 COT を使う
  if (input.cpanxw && input.cpanxw.ok) {
    specs.push({
      id: "cpanxw",
      label: "CP-ANX-W",
      obsUnit: "週",
      kind: "diff",
      res: input.cpanxw,
    });
  } else if (input.cotJpy && input.cotJpy.ok) {
    specs.push({
      id: "cot-jpy",
      label: "日本円先物COT",
      obsUnit: "週",
      kind: "diff",
      res: input.cotJpy,
    });
  }

  const all: MoveHintItem[] = [];
  for (const spec of specs) {
    if (!spec.res || !spec.res.ok) continue;
    const item = evaluateMoveHint(
      spec.id,
      spec.label,
      spec.obsUnit,
      spec.kind,
      spec.res.data,
      win.from,
      win.to,
      windowObs,
      threshold,
    );
    if (item) all.push(item);
  }

  const notable = all
    .filter((item) => item.notable)
    .sort((a, b) => a.stats.topPercent - b.stats.topPercent);

  const summaryText = notable.length > 0 ? notable[0].text : "いつもの範囲です";

  return {
    all,
    notable,
    summaryText,
    availableCount: all.length,
  };
}

export interface AnomalyMilestone {
  readonly id: "sq" | "yearEndRally" | "turnOfMonth" | "sellInMay";
  readonly label: string;
  readonly date: string;
  readonly endDate: string | null;
  readonly ongoing: boolean;
  readonly daysUntil: number;
  readonly text: string;
}

function formatMonthDay(iso: string): string {
  const m = Number(iso.slice(5, 7));
  const d = Number(iso.slice(8, 10));
  return `${m}/${d}`;
}

/**
 * anomalyRules に定義された次の節目（SQ・年末ラリー・月末月初・5〜10月切替）の日付と日数を近い順に最大 limit 件返す。
 */
export function nextAnomalyMilestones(
  todayJst: string,
  limit = 2,
): AnomalyMilestone[] {
  if (limit <= 0) return [];

  const candidates: AnomalyMilestone[] = [];

  const sq = sqWeek(todayJst);
  const sqOngoing = sq.state.state === "in";
  const sqDays = daysUntil(todayJst, sq.sqDate);
  const sqLabel = sq.major ? "メジャーSQ" : "SQ";
  candidates.push({
    id: "sq",
    label: sqLabel,
    date: sq.sqDate,
    endDate: sq.sqDate,
    ongoing: sqOngoing,
    daysUntil: Math.max(0, sqDays),
    text: sqOngoing
      ? `${sqLabel}週（${formatMonthDay(sq.sqDate)}まであと${Math.max(0, sqDays)}日）`
      : `${sqLabel}（${formatMonthDay(sq.sqDate)}・あと${Math.max(0, sqDays)}日）`,
  });

  const rally = yearEndRally(todayJst);
  const rallyOngoing = rally.state.state === "in";
  const rallyDays = rally.state.state === "in" ? 0 : rally.state.daysUntil;
  candidates.push({
    id: "yearEndRally",
    label: "年末ラリー期間",
    date: rally.state.start,
    endDate: rally.state.end,
    ongoing: rallyOngoing,
    daysUntil: rallyDays,
    text: rallyOngoing
      ? `年末ラリー期間中（${formatMonthDay(rally.state.end)}まで）`
      : `年末ラリー期間（${formatMonthDay(rally.state.start)}開始・あと${rallyDays}日）`,
  });

  const tom = turnOfMonth(todayJst);
  const tomOngoing = tom.state.state === "in";
  const tomDays = tom.state.state === "in" ? 0 : tom.state.daysUntil;
  candidates.push({
    id: "turnOfMonth",
    label: "月末月初",
    date: tom.start,
    endDate: tom.end,
    ongoing: tomOngoing,
    daysUntil: tomDays,
    text: tomOngoing
      ? `月末月初期間中（${formatMonthDay(tom.end)}まで）`
      : `月末月初（${formatMonthDay(tom.start)}開始・あと${tomDays}日）`,
  });

  const sim = sellInMay(todayJst);
  const simLabel =
    sim.phase === "nov-apr" ? "5〜10月区間の開始" : "11〜4月区間の開始";
  candidates.push({
    id: "sellInMay",
    label: simLabel,
    date: sim.nextSwitch,
    endDate: null,
    ongoing: false,
    daysUntil: sim.daysToSwitch,
    text: `${simLabel}（${formatMonthDay(sim.nextSwitch)}・あと${sim.daysToSwitch}日）`,
  });

  candidates.sort((a, b) => {
    if (a.ongoing !== b.ongoing) return a.ongoing ? -1 : 1;
    if (a.daysUntil !== b.daysUntil) return a.daysUntil - b.daysUntil;
    return a.date.localeCompare(b.date);
  });

  return candidates.slice(0, limit);
}
