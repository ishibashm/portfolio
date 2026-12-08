import { solarTermsForYear } from "@/lib/kanshi";
import {
  addDays,
  defaultIsHoliday,
  diffDays,
  isWeekday,
  sqForMonth,
} from "../anomalyRules";
import { moonPhaseDays } from "../astroCalendar";
import type { DatePoint } from "../correlation";
import { quantileSorted } from "./stats";

export const EVENT_AVG_LABEL =
  "過去の同じイベント前後の平均（予測ではありません）";

export const MIN_EVENT_SAMPLE = 20;

export type HeroEventType = "newMoon" | "fullMoon" | "setsuiri" | "sq";

export interface HeroEventItem {
  readonly type: HeroEventType;
  readonly date: string;
  readonly label: string;
  readonly daysUntil: number;
}

export interface EventWindowPoint {
  readonly offset: number;
  /** 基準 0 に対する累積変化率（%）の平均 */
  readonly mean: number;
  /** 25分位（%） */
  readonly p25: number;
  /** 75分位（%） */
  readonly p75: number;
}

export type EventWindowAverageResult =
  | {
      readonly ok: true;
      readonly n: number;
      readonly halfWindow: number;
      readonly points: readonly EventWindowPoint[];
    }
  | {
      readonly ok: false;
      readonly n: number;
      readonly reason: "例が少ない";
    };

export interface EventWindowAverageInput {
  readonly points: readonly DatePoint[];
  readonly eventDates: readonly string[];
  readonly halfWindow?: number;
}

export interface AnchorEventPathInput {
  readonly avg: EventWindowAverageResult;
  readonly todayValue: number;
  readonly todayOffsetFromEvent: number;
  readonly todayJst?: string;
  readonly eventDate?: string;
}

export interface AnchoredEventPoint {
  readonly date: string;
  readonly offset: number;
  readonly mean: number;
  readonly p25: number;
  readonly p75: number;
}

const EVENT_TYPE_ORDER: Readonly<Record<HeroEventType, number>> = {
  newMoon: 0,
  fullMoon: 1,
  setsuiri: 2,
  sq: 3,
};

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

/**
 * 未来（todayJst より後〜todayJst + horizonDays）の新月・満月・節入り・SQ を日付順に返す。
 */
export function findFutureEvents(
  todayJst: string,
  horizonDays: number,
): HeroEventItem[] {
  if (!Number.isFinite(horizonDays) || horizonDays <= 0) return [];
  const from = addDays(todayJst, 1);
  const to = addDays(todayJst, Math.floor(horizonDays));
  if (from > to) return [];

  const items: HeroEventItem[] = [];

  const { newMoon, fullMoon } = moonPhaseDays(from, to);
  for (const date of newMoon) {
    items.push({
      type: "newMoon",
      date,
      label: "新月",
      daysUntil: diffDays(todayJst, date),
    });
  }
  for (const date of fullMoon) {
    items.push({
      type: "fullMoon",
      date,
      label: "満月",
      daysUntil: diffDays(todayJst, date),
    });
  }

  const startY = Number(from.slice(0, 4));
  const endY = Number(to.slice(0, 4));
  for (let y = startY; y <= endY; y++) {
    for (const term of solarTermsForYear(y)) {
      if (!term.changesMonth) continue;
      const date = term.atJst.slice(0, 10);
      if (date >= from && date <= to) {
        items.push({
          type: "setsuiri",
          date,
          label: `節入り（${term.name}）`,
          daysUntil: diffDays(todayJst, date),
        });
      }
    }
  }

  for (const { year, month } of enumerateYearMonths(from, to)) {
    const sq = sqForMonth(year, month, defaultIsHoliday);
    if (sq.sqDate >= from && sq.sqDate <= to) {
      items.push({
        type: "sq",
        date: sq.sqDate,
        label: sq.major ? "メジャーSQ" : "SQ",
        daysUntil: diffDays(todayJst, sq.sqDate),
      });
    }
  }

  items.sort((a, b) => {
    const cmp = a.date.localeCompare(b.date);
    if (cmp !== 0) return cmp;
    return EVENT_TYPE_ORDER[a.type] - EVENT_TYPE_ORDER[b.type];
  });

  return items;
}

/**
 * 指定した種類のイベントの過去日付（[from, to]）を昇順で返す。
 */
export function pastEventDates(
  type: HeroEventType,
  from: string,
  to: string,
): string[] {
  if (from > to) return [];

  if (type === "newMoon") {
    return Array.from(moonPhaseDays(from, to).newMoon).sort((a, b) =>
      a.localeCompare(b),
    );
  }
  if (type === "fullMoon") {
    return Array.from(moonPhaseDays(from, to).fullMoon).sort((a, b) =>
      a.localeCompare(b),
    );
  }
  if (type === "setsuiri") {
    const startY = Number(from.slice(0, 4));
    const endY = Number(to.slice(0, 4));
    const dates: string[] = [];
    for (let y = startY; y <= endY; y++) {
      for (const term of solarTermsForYear(y)) {
        if (!term.changesMonth) continue;
        const d = term.atJst.slice(0, 10);
        if (d >= from && d <= to) {
          dates.push(d);
        }
      }
    }
    return Array.from(new Set(dates)).sort((a, b) => a.localeCompare(b));
  }

  const sqDates: string[] = [];
  for (const { year, month } of enumerateYearMonths(from, to)) {
    const sq = sqForMonth(year, month, defaultIsHoliday);
    if (sq.sqDate >= from && sq.sqDate <= to) {
      sqDates.push(sq.sqDate);
    }
  }
  return Array.from(new Set(sqDates)).sort((a, b) => a.localeCompare(b));
}

function lowerBoundDate(obs: readonly DatePoint[], target: string): number {
  let lo = 0;
  let hi = obs.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (obs[mid].date < target) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  return lo;
}

/**
 * 各過去イベント日 e について、e 以降の最初の観測を基準 0 とし、
 * -halfWindow..+halfWindow 観測の累積変化率（%）の平均・25/75分位を返す。
 * 使えたイベント数 n が 20 未満なら { ok: false, n, reason: "例が少ない" } を返す。
 */
export function eventWindowAverage({
  points,
  eventDates,
  halfWindow = 10,
}: EventWindowAverageInput): EventWindowAverageResult {
  if (!Number.isInteger(halfWindow) || halfWindow < 1) {
    return { ok: false, n: 0, reason: "例が少ない" };
  }

  const byDate = new Map<string, number>();
  for (const p of points) {
    if (!Number.isFinite(p.value)) continue;
    byDate.set(p.date, p.value);
  }
  const obs: DatePoint[] = Array.from(byDate.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, value]) => ({ date, value }));

  const uniqueEvents = Array.from(new Set(eventDates)).sort((a, b) =>
    a.localeCompare(b),
  );

  const windowLen = halfWindow * 2 + 1;
  const buckets: number[][] = Array.from({ length: windowLen }, () => []);
  let usableCount = 0;

  for (const e of uniqueEvents) {
    const idx = lowerBoundDate(obs, e);
    if (idx >= obs.length) continue;
    if (idx - halfWindow < 0 || idx + halfWindow >= obs.length) continue;

    const base = obs[idx].value;
    if (base === 0 || !Number.isFinite(base)) continue;

    usableCount += 1;
    for (let j = -halfWindow; j <= halfWindow; j++) {
      const val = obs[idx + j].value;
      const pct = ((val - base) / base) * 100;
      buckets[j + halfWindow].push(pct);
    }
  }

  if (usableCount < MIN_EVENT_SAMPLE) {
    return { ok: false, n: usableCount, reason: "例が少ない" };
  }

  const resultPoints: EventWindowPoint[] = [];
  for (let j = -halfWindow; j <= halfWindow; j++) {
    const vals = buckets[j + halfWindow];
    let sum = 0;
    for (const v of vals) sum += v;
    const mean = sum / vals.length;
    vals.sort((a, b) => a - b);
    resultPoints.push({
      offset: j,
      mean,
      p25: quantileSorted(vals, 0.25),
      p75: quantileSorted(vals, 0.75),
    });
  }

  return {
    ok: true,
    n: usableCount,
    halfWindow,
    points: resultPoints,
  };
}

/** 営業日（平日）でない場合は翌営業日に寄せる。 */
export function nextOrSameWeekday(iso: string): string {
  let cur = iso;
  while (!isWeekday(cur)) {
    cur = addDays(cur, 1);
  }
  return cur;
}

/** 営業日（平日）ベースで n 営業日進める（負なら戻す）。 */
export function addWeekdays(iso: string, n: number): string {
  let cur = nextOrSameWeekday(iso);
  if (n === 0) return cur;
  const step = n > 0 ? 1 : -1;
  let remaining = Math.abs(n);
  while (remaining > 0) {
    cur = addDays(cur, step);
    if (isWeekday(cur)) {
      remaining -= 1;
    }
  }
  return cur;
}

/**
 * 2つの暦日（営業日寄せ後）のあいだの符号付き営業日数（to - from）。
 * from が to より前なら正、後なら負。
 */
export function businessDaysBetween(fromIso: string, toIso: string): number {
  const a = nextOrSameWeekday(fromIso);
  const b = nextOrSameWeekday(toIso);
  if (a === b) return 0;
  const step = a < b ? 1 : -1;
  let cur = a;
  let count = 0;
  while (cur !== b) {
    cur = addDays(cur, step);
    if (isWeekday(cur)) {
      count += step;
    }
  }
  return count;
}

/**
 * イベント前後の平均経路を今日の値に重ねる。
 * 今日がイベントの -halfWindow 営業日より後なら今日の位置から、
 * 前なら -halfWindow 営業日の位置から開始し、起点値を基準にした相対経路を返す。
 */
export function anchorEventPath({
  avg,
  todayValue,
  todayOffsetFromEvent,
  todayJst,
  eventDate,
}: AnchorEventPathInput): AnchoredEventPoint[] {
  if (!avg.ok || !Number.isFinite(todayValue)) return [];

  const startOffset = Math.max(-avg.halfWindow, todayOffsetFromEvent);
  if (startOffset > avg.halfWindow) return [];

  const basePoint = avg.points.find((p) => p.offset === startOffset);
  if (!basePoint) return [];

  const baseFactor = 1 + basePoint.mean / 100;
  if (baseFactor <= 0 || !Number.isFinite(baseFactor)) return [];

  const eventBizDate = eventDate
    ? nextOrSameWeekday(eventDate)
    : todayJst
      ? addWeekdays(todayJst, -todayOffsetFromEvent)
      : addWeekdays("2026-01-05", -todayOffsetFromEvent);

  const out: AnchoredEventPoint[] = [];
  for (const pt of avg.points) {
    if (pt.offset < startOffset) continue;
    const date = addWeekdays(eventBizDate, pt.offset);
    out.push({
      date,
      offset: pt.offset,
      mean: todayValue * ((1 + pt.mean / 100) / baseFactor),
      p25: todayValue * ((1 + pt.p25 / 100) / baseFactor),
      p75: todayValue * ((1 + pt.p75 / 100) / baseFactor),
    });
  }

  return out;
}
