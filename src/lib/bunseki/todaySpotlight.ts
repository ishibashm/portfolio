import { formatTemps, shortWeather } from "@/components/home/NationalWeather";
import type { TodayCalendarSummary } from "@/lib/bunseki/todayCalendar";
import type { NationalCityWeather } from "@/lib/todayWeather/national";

export interface ObservedWeatherPoint {
  readonly date: string;
  readonly tempMean: number | null;
  readonly precip: number | null;
}

export interface TodaySpotlightRegion {
  readonly prefCode: number;
  readonly city: string;
}

export interface TodaySpotlightHonmei {
  readonly star: number;
  readonly name: string;
}

export interface PersonalDirectionsSummary {
  readonly lucky: readonly string[];
  readonly unlucky: readonly string[];
}

export interface BuildTodaySpotlightInput {
  readonly todayJst: string;
  readonly calendar: TodayCalendarSummary | null | undefined;
  readonly weather: NationalCityWeather | null;
  readonly observed: ObservedWeatherPoint | null;
  readonly region?: TodaySpotlightRegion;
  readonly honmei?: TodaySpotlightHonmei | null;
  readonly personalDirections?: PersonalDirectionsSummary | null;
}

export interface TodaySpotlight {
  readonly weatherText: string;
  readonly directionText: string;
  readonly weatherFailed: boolean;
  readonly directionFailed: boolean;
  readonly needsProfileForDirection: boolean;
}

const DEFAULT_CITY = "東京";
const FAILED_TEXT = "取得できませんでした";

export function buildTodaySpotlight({
  calendar,
  weather,
  observed,
  region,
  honmei,
  personalDirections,
}: BuildTodaySpotlightInput): TodaySpotlight {
  const city = region?.city ?? weather?.city ?? DEFAULT_CITY;

  let weatherText = FAILED_TEXT;
  let weatherFailed = true;

  if (weather) {
    const sky = shortWeather(weather.today.weather);
    const rawTemps = formatTemps(weather.today, weather.tomorrow, "range");
    const temps = rawTemps === "— / —" ? "" : rawTemps.replace("℃/", "/");
    const popText = weather.pop !== undefined ? `（降水${weather.pop}%）` : "";
    weatherText = `${city}は${sky}${temps ? `、${temps}` : ""}${popText}`;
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
      weatherText = `${city}の直近の実績（${observed.date}）${parts.join("、")}`;
      weatherFailed = false;
    }
  }

  let directionText = FAILED_TEXT;
  let directionFailed = true;
  let needsProfileForDirection = false;

  if (honmei && personalDirections) {
    directionFailed = false;
    const luckyText =
      personalDirections.lucky.length > 0
        ? personalDirections.lucky.join("・")
        : "なし";
    const avoidText =
      personalDirections.unlucky.length > 0
        ? `。避けたい方位は${personalDirections.unlucky.join("・")}`
        : "";
    directionText = `あなたの本命星（${honmei.name}）の吉方位は${luckyText}${avoidText}`;
  } else if (calendar && Array.isArray(calendar.common)) {
    directionFailed = false;
    needsProfileForDirection = true;
    if (calendar.common.length > 0) {
      const avoid = calendar.common
        .map((c) => `${c.label}（${c.reason}）`)
        .join("・");
      directionText = `避けたい方位は${avoid}。吉方位は本命星で異なる（登録すると表示）`;
    } else {
      directionText =
        "全員に共通の避けたい方位はない。吉方位は本命星で異なる（登録すると表示）";
    }
  }

  return {
    weatherText,
    directionText,
    weatherFailed,
    directionFailed,
    needsProfileForDirection,
  };
}
