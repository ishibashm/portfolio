import {
  addDays,
  defaultIsHoliday,
  santaWindowForDecYear,
  sqForMonth,
  turnOfMonthWindow,
} from "./anomalyRules";
import {
  eclipseDays,
  mercuryRetrogradePeriods,
  moonPhaseDays,
} from "./astroCalendar";
import { solarTermsForYear } from "@/lib/kanshi";
import {
  buildMonthlyCalendar,
  type MonthlyCalendar,
} from "@/lib/monthlyCalendar";
import { ASTRO_INTERPRETATIONS } from "@/lib/timing/astroInterpretations";

export interface CalendarEventDay {
  readonly date: string;
  readonly ichiryu: boolean;
  readonly tensha: boolean;
  readonly taian: boolean;
  readonly doyou: boolean;
  readonly setsuiri: string | null;
  readonly solarTerm: string | null;
  readonly fullMoon: boolean;
  readonly newMoon: boolean;
  readonly mercuryRetro: boolean;
  readonly eclipse: string | null;
  readonly yearEndRally: boolean;
  readonly sellInMayHalf: "may-oct" | "nov-apr";
  readonly turnOfMonth: boolean;
  readonly sqWeek: boolean;
  readonly majorSq: boolean;
}

export type EventId =
  | "ichiryu"
  | "tensha"
  | "taian"
  | "doyou"
  | "setsuiri"
  | "fullMoon"
  | "newMoon"
  | "mercuryRetro"
  | "rain"
  | "yearEndRally"
  | "sellInMay"
  | "turnOfMonth"
  | "sqWeek";

export interface EventDef {
  readonly id: EventId;
  readonly label: string;
  readonly kind: "koyomi" | "astro" | "weather" | "anomaly";
  readonly note: string;
}

export const EVENT_DEFS: readonly EventDef[] = [
  {
    id: "ichiryu",
    label: "一粒万倍日",
    kind: "koyomi",
    note: "暦（占い上の目安）。選日のひとつで、月に4〜6日ほど巡ってきます。",
  },
  {
    id: "tensha",
    label: "天赦日",
    kind: "koyomi",
    note: "暦（占い上の目安）。吉日のひとつで、年に5〜6日程度と日数が限られます。",
  },
  {
    id: "taian",
    label: "大安",
    kind: "koyomi",
    note: "暦（占い上の目安）。六曜のひとつで、おおむね6日に1回巡ってきます。",
  },
  {
    id: "doyou",
    label: "土用",
    kind: "koyomi",
    note: "暦（占い上の目安）。立春・立夏・立秋・立冬の前の約18日間です。",
  },
  {
    id: "setsuiri",
    label: "節入りの日",
    kind: "koyomi",
    note: "暦（占い上の目安）。二十四節気のうち月が切り替わる節気の日です。",
  },
  {
    id: "fullMoon",
    label: "満月の日",
    kind: "astro",
    note: "天文の事実。astronomy-engine で計算した望（黄経差180°）の JST 日付です。",
  },
  {
    id: "newMoon",
    label: "新月の日",
    kind: "astro",
    note: "天文の事実。astronomy-engine で計算した朔（黄経差0°）の JST 日付です。",
  },
  {
    id: "mercuryRetro",
    label: "水星逆行中",
    kind: "astro",
    note: `天文の事実。地球から見た水星の見かけの動きが西向きになる期間です。${ASTRO_INTERPRETATIONS["mercury-retrograde"]}`,
  },
  {
    id: "rain",
    label: "雨の日",
    kind: "weather",
    note: "名古屋の日降水量が 1mm 以上の日（気象庁観測値）。",
  },
  {
    id: "yearEndRally",
    label: "年末ラリー期間",
    kind: "anomaly",
    note: "12月最後の米5営業日〜1月最初の2営業日（簡易近似）。",
  },
  {
    id: "sellInMay",
    label: "5〜10月（Sell in May の区間）",
    kind: "anomaly",
    note: "5月から10月までと、11月から4月までの比較。",
  },
  {
    id: "turnOfMonth",
    label: "月末月初",
    kind: "anomaly",
    note: "各月の最終平日〜翌月第3平日（祝日未除外の近似）。",
  },
  {
    id: "sqWeek",
    label: "SQ週",
    kind: "anomaly",
    note: "第2金曜（休日の場合は前営業日）を含む月〜金。",
  },
];

const monthlyCalCache = new Map<string, MonthlyCalendar>();

function getMonthlyCalendar(year: number, month: number): MonthlyCalendar {
  const key = `${year}-${String(month).padStart(2, "0")}`;
  const hit = monthlyCalCache.get(key);
  if (hit) return hit;
  const cal = buildMonthlyCalendar(year, month);
  monthlyCalCache.set(key, cal);
  return cal;
}

export function buildCalendarEvents(
  from: string,
  to: string,
): CalendarEventDay[] {
  if (from > to) return [];

  const startYear = Number(from.slice(0, 4));
  const endYear = Number(to.slice(0, 4));

  // Precompute solar terms map for all years in range (plus 1 buffer)
  const setsuiriByDate = new Map<string, string>();
  const solarTermByDate = new Map<string, string>();
  for (let y = startYear - 1; y <= endYear + 1; y++) {
    for (const term of solarTermsForYear(y)) {
      const d = term.atJst.slice(0, 10);
      solarTermByDate.set(d, term.name);
      if (term.changesMonth) {
        setsuiriByDate.set(d, term.name);
      }
    }
  }

  // Precompute Santa Claus rally windows
  const santaWindows: { start: string; end: string }[] = [];
  for (let y = startYear - 1; y <= endYear; y++) {
    santaWindows.push(santaWindowForDecYear(y));
  }

  // Precompute monthly Turn-of-Month and SQ windows
  const tomCache = new Map<string, { start: string; end: string }>();
  const sqCache = new Map<
    string,
    { sqDate: string; major: boolean; weekStart: string }
  >();

  function getTom(y: number, m: number) {
    const k = `${y}-${m}`;
    let v = tomCache.get(k);
    if (!v) {
      v = turnOfMonthWindow(y, m);
      tomCache.set(k, v);
    }
    return v;
  }

  function getSq(y: number, m: number) {
    const k = `${y}-${m}`;
    let v = sqCache.get(k);
    if (!v) {
      v = sqForMonth(y, m, defaultIsHoliday);
      sqCache.set(k, v);
    }
    return v;
  }

  // Precompute astronomical events for range
  const { newMoon: newMoonSet, fullMoon: fullMoonSet } = moonPhaseDays(
    from,
    to,
  );
  const mercuryPeriods = mercuryRetrogradePeriods(from, to);
  const eclipseByDate = new Map<string, string>();
  for (const e of eclipseDays(from, to)) {
    eclipseByDate.set(e.date, e.label);
  }

  const out: CalendarEventDay[] = [];
  for (let cur = from; cur <= to; cur = addDays(cur, 1)) {
    const year = Number(cur.slice(0, 4));
    const month = Number(cur.slice(5, 7));

    const cal = getMonthlyCalendar(year, month);
    const dayEntry = cal.days.find((d) => d.date === cur);

    const ichiryu = dayEntry
      ? dayEntry.luckyLabels.includes("一粒万倍日")
      : false;
    const tensha = dayEntry ? dayEntry.luckyLabels.includes("天赦日") : false;
    const taian = dayEntry ? dayEntry.rokuyo === "大安" : false;
    const doyou = dayEntry ? dayEntry.inDoyou : false;

    const fullMoon = fullMoonSet.has(cur);
    const newMoon = newMoonSet.has(cur);
    const mercuryRetro = mercuryPeriods.some(
      (p) => cur >= p.start && cur <= p.end,
    );
    const eclipse = eclipseByDate.get(cur) ?? null;

    const yearEndRally = santaWindows.some(
      (w) => cur >= w.start && cur <= w.end,
    );
    const sellInMayHalf: "may-oct" | "nov-apr" =
      month >= 5 && month <= 10 ? "may-oct" : "nov-apr";

    const prevY = month === 1 ? year - 1 : year;
    const prevM = month === 1 ? 12 : month - 1;
    const prevTom = getTom(prevY, prevM);
    const curTom = getTom(year, month);
    const turnOfMonth =
      (cur >= prevTom.start && cur <= prevTom.end) ||
      (cur >= curTom.start && cur <= curTom.end);

    const curSq = getSq(year, month);
    const sqWeek = cur >= curSq.weekStart && cur <= curSq.sqDate;
    const majorSq = sqWeek && curSq.major;

    out.push({
      date: cur,
      ichiryu,
      tensha,
      taian,
      doyou,
      setsuiri: setsuiriByDate.get(cur) ?? null,
      solarTerm: solarTermByDate.get(cur) ?? null,
      fullMoon,
      newMoon,
      mercuryRetro,
      eclipse,
      yearEndRally,
      sellInMayHalf,
      turnOfMonth,
      sqWeek,
      majorSq,
    });
  }

  return out;
}
