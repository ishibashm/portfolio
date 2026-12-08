import {
  buildMonthlyCalendar,
  weekdayLabel,
  type CalendarDay,
} from "@/lib/monthlyCalendar";
import { addDays } from "./anomalyRules";
import {
  eclipseDays,
  mercuryRetrogradePeriods,
  moonPhaseDays,
  type EclipseDay,
} from "./astroCalendar";
import type { SourceInfo } from "./decisionSources";
import { daysUntil } from "./decisionStats";

export interface MovementLink {
  readonly href: string;
  readonly label: string;
}

export const MOVEMENT_LINKS: readonly MovementLink[] = [
  { href: "/houi/today", label: "今日の方位盤" },
  { href: "/houi/planner", label: "引越し・旅行の方位プランナー" },
  { href: "/calendar", label: "月別カレンダー" },
];

export const MOVEMENT_NOTE =
  "暦（大安・天赦日・一粒万倍日・土用）は占い上の目安です。方位は本命星（生年月日）で変わるため文には含めず、方位盤・プランナーへのリンクから確認できます。満月・新月・水星の見かけの逆行・日食・月食は astronomy-engine による天文の事実です。先の日の天気は取得できないため扱っていません。";

export const MOVEMENT_SOURCES: readonly SourceInfo[] = [
  {
    name: "国立天文台 暦要項・astronomy-engine（天文の事実）",
    url: "https://eco.mtk.nao.ac.jp/koyomi/yoko/2026/rekiyou262.html",
    termsUrl: "https://eco.mtk.nao.ac.jp/koyomi/yoko/2026/rekiyou262.html",
    termsLabel: "国立天文台 暦要項・MIT License（astronomy-engine）",
    note: "二十四節気・満月・新月・水星の見かけの逆行・日食月食は天文の事実。六曜・選日・土用は暦（占い上の目安）。",
  },
];

export interface MoveDayNearEclipse {
  readonly date: string;
  readonly kind: EclipseDay["kind"];
  readonly type: string;
  readonly label: string;
  /** eclipseDate - moveDate（-1, 0, +1） */
  readonly dayOffset: number;
}

export interface MoveDayAstroFacts {
  readonly moonPhase: "fullMoon" | "newMoon" | null;
  readonly mercuryRetrograde: boolean;
  readonly nearEclipse: MoveDayNearEclipse | null;
  readonly summary: string;
}

export interface MoveDayCandidate {
  readonly date: string;
  readonly weekday: number;
  readonly weekdayLabel: string;
  readonly rokuyo: string;
  readonly luckyLabels: readonly string[];
  readonly daysUntil: number;
  readonly astro: MoveDayAstroFacts;
  readonly text: string;
  readonly links: readonly MovementLink[];
  readonly note: string;
  readonly astrology: true;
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

function formatAstroSummary(
  moonPhase: "fullMoon" | "newMoon" | null,
  mercuryRetrograde: boolean,
  nearEclipse: MoveDayNearEclipse | null,
): string {
  const parts: string[] = [
    mercuryRetrograde ? "水星は見かけの逆行期間中" : "水星は逆行期間外",
  ];
  if (moonPhase === "fullMoon") {
    parts.push("満月");
  } else if (moonPhase === "newMoon") {
    parts.push("新月");
  }
  if (nearEclipse) {
    if (nearEclipse.dayOffset === 0) {
      parts.push(`${nearEclipse.label}当日`);
    } else {
      parts.push(`${nearEclipse.label}の前後1日`);
    }
  }
  return `${parts.join("・")}（天文の事実）`;
}

function formatMoveDayText(
  day: CalendarDay,
  days: number,
  astroSummary: string,
): string {
  const m = Number(day.date.slice(5, 7));
  const d = Number(day.date.slice(8, 10));
  const wd = weekdayLabel(day.weekday);
  const labels = [day.rokuyo, ...day.luckyLabels].filter(Boolean);
  return `引越し・旅行：${m}/${d}（${wd}）${labels.join("・")}、あと${days}日｜${astroSummary}｜占い上の目安`;
}

/**
 * buildMonthlyCalendar の recommended（大安 または 天赦日/一粒万倍日で土用の障りなし）から、
 * todayJst より後の最初の count 日を返し、各日の天文の事実を添える。
 */
export function nextMoveDays(todayJst: string, count = 2): MoveDayCandidate[] {
  if (count <= 0) return [];

  const startYear = Number(todayJst.slice(0, 4));
  const startMonth = Number(todayJst.slice(5, 7));

  const picked: CalendarDay[] = [];
  const maxMonthOffset = Math.max(6, count * 2);

  for (
    let offset = 0;
    offset <= maxMonthOffset && picked.length < count;
    offset++
  ) {
    const { year, month } = addMonths(startYear, startMonth, offset);
    const cal = buildMonthlyCalendar(year, month);
    for (const day of cal.recommended) {
      if (day.date <= todayJst) continue;
      picked.push(day);
      if (picked.length >= count) break;
    }
  }

  if (picked.length === 0) return [];

  const firstDate = picked[0].date;
  const lastDate = picked[picked.length - 1].date;
  const fromBuf = addDays(firstDate, -2);
  const toBuf = addDays(lastDate, 2);

  const { fullMoon, newMoon } = moonPhaseDays(firstDate, lastDate);
  const mercuryPeriods = mercuryRetrogradePeriods(firstDate, lastDate);
  const eclipses = eclipseDays(fromBuf, toBuf);

  return picked.map((day) => {
    const moonPhase: "fullMoon" | "newMoon" | null = fullMoon.has(day.date)
      ? "fullMoon"
      : newMoon.has(day.date)
        ? "newMoon"
        : null;

    const mercuryRetrograde = mercuryPeriods.some(
      (p) => day.date >= p.start && day.date <= p.end,
    );

    let nearEclipse: MoveDayNearEclipse | null = null;
    for (const e of eclipses) {
      const offset = daysUntil(day.date, e.date);
      if (Math.abs(offset) <= 1) {
        nearEclipse = {
          date: e.date,
          kind: e.kind,
          type: e.type,
          label: e.label,
          dayOffset: offset,
        };
        break;
      }
    }

    const astroSummary = formatAstroSummary(
      moonPhase,
      mercuryRetrograde,
      nearEclipse,
    );
    const days = daysUntil(todayJst, day.date);

    return {
      date: day.date,
      weekday: day.weekday,
      weekdayLabel: weekdayLabel(day.weekday),
      rokuyo: day.rokuyo,
      luckyLabels: [...day.luckyLabels],
      daysUntil: days,
      astro: {
        moonPhase,
        mercuryRetrograde,
        nearEclipse,
        summary: astroSummary,
      },
      text: formatMoveDayText(day, days, astroSummary),
      links: MOVEMENT_LINKS,
      note: MOVEMENT_NOTE,
      astrology: true as const,
    };
  });
}
