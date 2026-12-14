import { todayInJapan } from "@/utils/japanDate";
import { getAmedasMinimum } from "./amedas";
import { fetchJson } from "./fetchJson";
import {
  JMA_REVALIDATE_SECONDS,
  jmaForecastUrl,
  parseJmaForecast,
} from "./jma";
import type { NationalCityWeather } from "./national";
import { PREFECTURES } from "./prefectures";

/**
 * 都道府県コード（1〜47）に対応する気象庁の府県予報を取得し、
 * NationalCityWeather 形式で返す。失敗時は null。
 */
export async function getPrefWeather(
  prefCode: number,
  fetchImpl?: typeof fetch,
  now: Date = new Date(),
): Promise<NationalCityWeather | null> {
  const pref = PREFECTURES.find((p) => p.code === prefCode);
  if (!pref) return null;

  const json = await fetchJson(
    jmaForecastUrl(pref.office),
    JMA_REVALIDATE_SECONDS,
    fetchImpl,
  );
  if (!json) return null;

  const forecast = parseJmaForecast(json, pref);
  if (
    !forecast ||
    typeof forecast.areaName !== "string" ||
    forecast.days.length === 0 ||
    forecast.days.some(
      (day) =>
        !/^\d{4}-\d{2}-\d{2}$/.test(day.date) ||
        !Number.isFinite(Date.parse(day.date)),
    )
  ) {
    return null;
  }

  const [firstDay, tomorrow] = forecast.days;
  let today = firstDay;
  const pops = forecast.pops.filter(
    (p) =>
      p.date === today.date &&
      new Date(`${p.date}T00:00:00+09:00`).getTime() + p.endHour * 3600000 >
        now.getTime(),
  );

  if (today.min === undefined && today.date === todayInJapan(now)) {
    const min = await getAmedasMinimum(pref.amedas, now, fetchImpl).catch(
      () => undefined,
    );
    if (min !== undefined && (today.max === undefined || min < today.max)) {
      today = { ...today, min };
    }
  }

  return {
    city: pref.city,
    areaName: forecast.areaName,
    prefectureCode: pref.code,
    today,
    tomorrow,
    reportDatetime: forecast.reportDatetime,
    ...(pops.length ? { pop: Math.max(...pops.map((p) => p.pop)) } : {}),
  };
}
