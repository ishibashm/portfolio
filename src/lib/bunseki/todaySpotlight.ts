import { formatTemps, shortWeather } from "@/components/home/NationalWeather";
import type { TodayCalendarSummary } from "@/lib/bunseki/todayCalendar";
import type { getNationalWeather } from "@/lib/todayWeather/national";

export interface ObservedWeatherPoint {
  readonly date: string;
  readonly tempMean: number | null;
  readonly precip: number | null;
}

export interface BuildTodaySpotlightInput {
  readonly todayJst: string;
  readonly calendar: TodayCalendarSummary | null | undefined;
  readonly weather: Awaited<ReturnType<typeof getNationalWeather>> | null;
  readonly observed: ObservedWeatherPoint | null;
}

export interface TodaySpotlight {
  readonly weatherText: string;
  readonly directionText: string;
  readonly weatherFailed: boolean;
  readonly directionFailed: boolean;
}

const NAGOYA_PREF_CODE = 23;
const FAILED_TEXT = "取得できませんでした";

export function buildTodaySpotlight({
  calendar,
  weather,
  observed,
}: BuildTodaySpotlightInput): TodaySpotlight {
  let weatherText = FAILED_TEXT;
  let weatherFailed = true;

  const nagoya = weather?.cities.find(
    (c) => c.prefectureCode === NAGOYA_PREF_CODE,
  );
  if (nagoya) {
    const sky = shortWeather(nagoya.today.weather);
    const rawTemps = formatTemps(nagoya.today, nagoya.tomorrow, "range");
    const temps = rawTemps === "— / —" ? "" : rawTemps.replace("℃/", "/");
    const popText = nagoya.pop !== undefined ? `（降水${nagoya.pop}%）` : "";
    weatherText = `名古屋は${sky}${temps ? `、${temps}` : ""}${popText}`;
    weatherFailed = false;
  } else if (observed) {
    const parts: string[] = [];
    if (observed.tempMean !== null) {
      parts.push(`平均${observed.tempMean.toFixed(1)}℃`);
    }
    if (observed.precip !== null) {
      parts.push(`降水${observed.precip.toFixed(1)}mm`);
    }
    if (parts.length > 0) {
      weatherText = `直近の実績（${observed.date}）${parts.join("、")}`;
      weatherFailed = false;
    }
  }

  let directionText = FAILED_TEXT;
  let directionFailed = true;

  if (calendar && Array.isArray(calendar.common)) {
    directionFailed = false;
    if (calendar.common.length > 0) {
      const avoid = calendar.common
        .map((c) => `${c.label}（${c.reason}）`)
        .join("・");
      directionText = `避けたい方位は${avoid}。吉方位は本命星で異なる`;
    } else {
      directionText = "全員に共通の避けたい方位はない。吉方位は本命星で異なる";
    }
  }

  return {
    weatherText,
    directionText,
    weatherFailed,
    directionFailed,
  };
}
