import { diffDays } from "@/lib/bunseki/anomalyRules";
import { solarTermsForYear } from "@/lib/kanshi";
import { STAR_NAMES } from "@/lib/kigakuContent";
import {
  buildMonthlyCalendar,
  weekdayLabel,
  type CalendarDay,
} from "@/lib/monthlyCalendar";
import { buildTodayBoard } from "@/lib/todayDirections";
import { todayInJapan } from "@/utils/japanDate";

export interface UpcomingCalendarDay {
  date: string;
  weekday: number;
  weekdayLabel: string;
  rokuyo: string;
  luckyLabels: string[];
  daysUntil: number;
}

export interface SolarTermRef {
  name: string;
  date: string;
  daysUntil: number;
}

export interface TodayCalendarSummary {
  date: string;
  centerStar: number;
  centerStarName: string;
  common: { direction: string; label: string; reason: string }[];
  rokuyo: string;
  luckyLabels: string[];
  kanshiDay: string;
  inDoyou: boolean;
  isMabi: boolean;
  nextTensha: UpcomingCalendarDay | null;
  nextIchiryu: UpcomingCalendarDay | null;
  nextRecommendedMove: UpcomingCalendarDay | null;
  previousSolarTerm: SolarTermRef | null;
  nextSolarTerm: SolarTermRef | null;
  doyou: { start: string; end: string } | null;
}

function toUpcoming(day: CalendarDay, today: string): UpcomingCalendarDay {
  return {
    date: day.date,
    weekday: day.weekday,
    weekdayLabel: weekdayLabel(day.weekday),
    rokuyo: day.rokuyo,
    luckyLabels: [...day.luckyLabels],
    daysUntil: diffDays(today, day.date),
  };
}

function addMonths(
  year: number,
  month: number,
  offset: number,
): { year: number; month: number } {
  const zeroBased = year * 12 + (month - 1) + offset;
  return {
    year: Math.floor(zeroBased / 12),
    month: (zeroBased % 12) + 1,
  };
}

export function buildTodayCalendarSummary(
  now: Date = new Date(),
): TodayCalendarSummary {
  const today = todayInJapan(now);
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));

  const board = buildTodayBoard(now);
  const calendars = [0, 1, 2, 3, 4].map((offset) => {
    const ym = addMonths(year, month, offset);
    return buildMonthlyCalendar(ym.year, ym.month);
  });

  const currentCal = calendars[0];
  const todayEntry = currentCal.days.find((d) => d.date === today);

  let nextTensha: UpcomingCalendarDay | null = null;
  let nextIchiryu: UpcomingCalendarDay | null = null;
  let nextRecommendedMove: UpcomingCalendarDay | null = null;

  for (const cal of calendars) {
    if (!nextTensha || !nextIchiryu) {
      for (const day of cal.days) {
        if (day.date <= today) continue;
        if (!nextTensha && day.luckyLabels.includes("天赦日")) {
          nextTensha = toUpcoming(day, today);
        }
        if (!nextIchiryu && day.luckyLabels.includes("一粒万倍日")) {
          nextIchiryu = toUpcoming(day, today);
        }
        if (nextTensha && nextIchiryu) break;
      }
    }
    if (!nextRecommendedMove) {
      const rec = cal.recommended.find((d) => d.date > today);
      if (rec) {
        nextRecommendedMove = toUpcoming(rec, today);
      }
    }
    if (nextTensha && nextIchiryu && nextRecommendedMove) break;
  }

  const allTerms = [
    ...solarTermsForYear(year - 1),
    ...solarTermsForYear(year),
    ...solarTermsForYear(year + 1),
  ].map((term) => {
    const date = term.atJst.slice(0, 10);
    return {
      name: term.name,
      date,
      daysUntil: diffDays(today, date),
    };
  });

  let previousSolarTerm: SolarTermRef | null = null;
  let nextSolarTerm: SolarTermRef | null = null;
  for (const term of allTerms) {
    if (term.date <= today) {
      previousSolarTerm = term;
    } else if (!nextSolarTerm) {
      nextSolarTerm = term;
      break;
    }
  }

  let doyou: { start: string; end: string } | null = null;
  if (currentCal.doyou && currentCal.doyou.end >= today) {
    doyou = currentCal.doyou;
  } else if (calendars[1].doyou) {
    doyou = calendars[1].doyou;
  }

  return {
    date: today,
    centerStar: board.center,
    centerStarName: STAR_NAMES[board.center] ?? "",
    common: board.common.map((item) => ({
      direction: item.direction,
      label: item.label,
      reason: item.reason,
    })),
    rokuyo: todayEntry?.rokuyo ?? "",
    luckyLabels: todayEntry ? [...todayEntry.luckyLabels] : [],
    kanshiDay: todayEntry?.kanshi.day ?? "",
    inDoyou: todayEntry?.inDoyou ?? false,
    isMabi: todayEntry?.isMabi ?? false,
    nextTensha,
    nextIchiryu,
    nextRecommendedMove,
    previousSolarTerm,
    nextSolarTerm,
    doyou,
  };
}
