import { solarTermsForYear } from "@/lib/kanshi";
import { isJapaneseHoliday } from "@/utils/lunar";

const DAY_MS = 86_400_000;

export type PeriodState =
  | { state: "in"; start: string; end: string; daysLeft: number }
  | { state: "upcoming"; start: string; end: string; daysUntil: number };

function parseIsoUtc(iso: string): number {
  const y = Number(iso.slice(0, 4));
  const m = Number(iso.slice(5, 7));
  const d = Number(iso.slice(8, 10));
  return Date.UTC(y, m - 1, d);
}

function formatIsoUtc(ms: number): string {
  const dt = new Date(ms);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const d = String(dt.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function isoDate(year: number, month: number, day: number): string {
  return formatIsoUtc(Date.UTC(year, month - 1, day));
}

export function addDays(iso: string, n: number): string {
  return formatIsoUtc(parseIsoUtc(iso) + n * DAY_MS);
}

export function diffDays(a: string, b: string): number {
  return Math.round((parseIsoUtc(b) - parseIsoUtc(a)) / DAY_MS);
}

export function weekdayOf(iso: string): number {
  return new Date(parseIsoUtc(iso)).getUTCDay();
}

export function isWeekday(iso: string): boolean {
  const wd = weekdayOf(iso);
  return wd >= 1 && wd <= 5;
}

export function periodState(
  today: string,
  start: string,
  end: string,
): PeriodState | null {
  if (today > end) return null;
  if (today >= start) {
    return {
      state: "in",
      start,
      end,
      daysLeft: diffDays(today, end),
    };
  }
  return {
    state: "upcoming",
    start,
    end,
    daysUntil: diffDays(today, start),
  };
}

/**
 * Santa Claus rally window for a given December year:
 * last 5 US trading days of December + first 2 US trading days of January.
 * Approximation: US trading days are weekdays excluding Dec 25 and Jan 1
 * (observed holiday shifts are not applied).
 */
export function santaWindowForDecYear(decYear: number): {
  start: string;
  end: string;
} {
  let decCount = 0;
  let start = `${decYear}-12-31`;
  for (let day = 31; day >= 1; day--) {
    const d = isoDate(decYear, 12, day);
    if (isWeekday(d) && day !== 25) {
      decCount += 1;
      if (decCount === 5) {
        start = d;
        break;
      }
    }
  }

  let janCount = 0;
  let end = `${decYear + 1}-01-02`;
  for (let day = 1; day <= 31; day++) {
    const d = isoDate(decYear + 1, 1, day);
    if (isWeekday(d) && day !== 1) {
      janCount += 1;
      if (janCount === 2) {
        end = d;
        break;
      }
    }
  }

  return { start, end };
}

export function yearEndRally(today: string): {
  name: string;
  windowText: string;
  approxNote: string;
  state: PeriodState;
} {
  const year = Number(today.slice(0, 4));
  const prev = santaWindowForDecYear(year - 1);
  const chosen = today <= prev.end ? prev : santaWindowForDecYear(year);
  const state = periodState(today, chosen.start, chosen.end)!;

  return {
    name: "年末ラリー（サンタクロース・ラリー）",
    windowText: `${chosen.start}〜${chosen.end}`,
    approxNote:
      "米国の営業日は土日および12月25日・1月1日を除いた簡易近似です（振替休日は考慮していません）。",
    state,
  };
}

export function defaultTermDate(year: number, name: string): string | null {
  const terms = solarTermsForYear(year);
  const found = terms.find((t) => t.name === name);
  return found ? found.atJst.slice(0, 10) : null;
}

export interface SetsubunHiganEvent {
  label: "節分" | "春の彼岸";
  start: string;
  end: string;
  state: PeriodState;
}

function buildSetsubunHiganForYear(
  year: number,
  today: string,
  termDate: (year: number, name: string) => string | null,
): SetsubunHiganEvent[] {
  const events: SetsubunHiganEvent[] = [];

  const risshun = termDate(year, "立春");
  if (risshun) {
    const setsubun = addDays(risshun, -1);
    const st = periodState(today, setsubun, setsubun);
    if (st) {
      events.push({
        label: "節分",
        start: setsubun,
        end: setsubun,
        state: st,
      });
    }
  }

  const shunbun = termDate(year, "春分");
  if (shunbun) {
    const start = addDays(shunbun, -3);
    const end = addDays(shunbun, 3);
    const st = periodState(today, start, end);
    if (st) {
      events.push({
        label: "春の彼岸",
        start,
        end,
        state: st,
      });
    }
  }

  return events;
}

export function setsubunHigan(
  today: string,
  termDate: (year: number, name: string) => string | null = defaultTermDate,
): { next: SetsubunHiganEvent[] } {
  const year = Number(today.slice(0, 4));
  const current = buildSetsubunHiganForYear(year, today, termDate);
  if (current.length > 0) {
    return { next: current };
  }
  return { next: buildSetsubunHiganForYear(year + 1, today, termDate) };
}

export function sellInMay(today: string): {
  phase: "may-oct" | "nov-apr";
  phaseLabel: string;
  nextSwitch: string;
  daysToSwitch: number;
} {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));

  if (month >= 5 && month <= 10) {
    const nextSwitch = isoDate(year, 11, 1);
    return {
      phase: "may-oct",
      phaseLabel: "5〜10月",
      nextSwitch,
      daysToSwitch: diffDays(today, nextSwitch),
    };
  }

  const nextSwitch =
    month >= 11 ? isoDate(year + 1, 5, 1) : isoDate(year, 5, 1);
  return {
    phase: "nov-apr",
    phaseLabel: "11〜4月",
    nextSwitch,
    daysToSwitch: diffDays(today, nextSwitch),
  };
}

function lastWeekdayOfMonth(year: number, month: number): string {
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  for (let day = lastDay; day >= 1; day--) {
    const d = isoDate(year, month, day);
    if (isWeekday(d)) return d;
  }
  return isoDate(year, month, lastDay);
}

function nthWeekdayOfMonth(year: number, month: number, n: number): string {
  let count = 0;
  for (let day = 1; day <= 31; day++) {
    const d = isoDate(year, month, day);
    if (isWeekday(d)) {
      count += 1;
      if (count === n) return d;
    }
  }
  return isoDate(year, month, n);
}

export function turnOfMonthWindow(
  year: number,
  month: number,
): { start: string; end: string } {
  const nextYear = month === 12 ? year + 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;
  return {
    start: lastWeekdayOfMonth(year, month),
    end: nthWeekdayOfMonth(nextYear, nextMonth, 3),
  };
}

export function turnOfMonth(today: string): {
  state: PeriodState;
  start: string;
  end: string;
  approxNote: string;
} {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  const prevYear = month === 1 ? year - 1 : year;
  const prevMonth = month === 1 ? 12 : month - 1;

  const prevWin = turnOfMonthWindow(prevYear, prevMonth);
  const chosen =
    today <= prevWin.end ? prevWin : turnOfMonthWindow(year, month);
  const state = periodState(today, chosen.start, chosen.end)!;

  return {
    state,
    start: chosen.start,
    end: chosen.end,
    approxNote: "平日（月〜金）のみで判定しており、祝日は除外していません。",
  };
}

export function defaultIsHoliday(iso: string): boolean {
  return isJapaneseHoliday(new Date(`${iso}T12:00:00+09:00`)).isHoliday;
}

export function sqForMonth(
  year: number,
  month: number,
  isHoliday: (iso: string) => boolean,
): { sqDate: string; major: boolean; weekStart: string } {
  const firstWd = weekdayOf(isoDate(year, month, 1));
  const firstFriday = 1 + ((5 - firstWd + 7) % 7);
  const secondFriday = firstFriday + 7;

  let sqDate = isoDate(year, month, secondFriday);
  while (!isWeekday(sqDate) || isHoliday(sqDate)) {
    sqDate = addDays(sqDate, -1);
  }

  const wd = weekdayOf(sqDate);
  const weekStart = addDays(sqDate, -(wd - 1));
  const major = month === 3 || month === 6 || month === 9 || month === 12;

  return { sqDate, major, weekStart };
}

export function sqWeek(
  today: string,
  isHoliday: (iso: string) => boolean = defaultIsHoliday,
): {
  sqDate: string;
  major: boolean;
  weekStart: string;
  state: PeriodState;
} {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));

  const current = sqForMonth(year, month, isHoliday);
  const chosen =
    today <= current.sqDate
      ? current
      : sqForMonth(
          month === 12 ? year + 1 : year,
          month === 12 ? 1 : month + 1,
          isHoliday,
        );

  const state = periodState(today, chosen.weekStart, chosen.sqDate)!;
  return {
    sqDate: chosen.sqDate,
    major: chosen.major,
    weekStart: chosen.weekStart,
    state,
  };
}
