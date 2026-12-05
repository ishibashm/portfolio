import { describe, expect, it } from "vitest";
import type { TodayCalendarSummary } from "@/lib/bunseki/todayCalendar";
import { buildTodaySpotlight } from "@/lib/bunseki/todaySpotlight";
import type { NationalCityWeather } from "@/lib/todayWeather/national";

function makeCalendar(
  common: TodayCalendarSummary["common"],
): TodayCalendarSummary {
  return {
    date: "2026-12-05",
    centerStar: 1,
    centerStarName: "一白水星",
    common,
    rokuyo: "先負",
    luckyLabels: [],
    kanshiDay: "甲子",
    inDoyou: false,
    isMabi: false,
    nextTensha: null,
    nextIchiryu: null,
    nextRecommendedMove: null,
    previousSolarTerm: null,
    nextSolarTerm: null,
    doyou: null,
  };
}

function makeCityWeather(
  override: Partial<NationalCityWeather> = {},
): NationalCityWeather {
  return {
    prefectureCode: 13,
    city: "東京",
    areaName: "東京地方",
    today: {
      date: "2026-12-05",
      weather: "晴れ　時々　くもり",
      max: 15,
      min: 5,
    },
    tomorrow: {
      date: "2026-12-06",
      weather: "くもり",
      max: 14,
      min: 4,
    },
    pop: 30,
    ...override,
  };
}

describe("buildTodaySpotlight", () => {
  it("formats Tokyo forecast with temps and pop, and lists common avoid directions when honmei is unknown", () => {
    const res = buildTodaySpotlight({
      todayJst: "2026-12-05",
      calendar: makeCalendar([
        { direction: "SW", label: "南西", reason: "五黄殺" },
        { direction: "N", label: "北", reason: "日破" },
      ]),
      weather: makeCityWeather(),
      observed: { date: "2026-12-04", tempMean: 12.3, precip: 0 },
      region: { prefCode: 13, city: "東京" },
    });

    expect(res.weatherFailed).toBe(false);
    expect(res.directionFailed).toBe(false);
    expect(res.needsProfileForDirection).toBe(true);
    expect(res.weatherText).toBe("東京は晴れ時々くもり、15/5℃（降水30%）");
    expect(res.directionText).toBe(
      "避けたい方位は南西（五黄殺）・北（日破）。吉方位は本命星で異なる（登録すると表示）",
    );
  });

  it("formats personal lucky and unlucky directions when honmei is known", () => {
    const res = buildTodaySpotlight({
      todayJst: "2026-12-05",
      calendar: makeCalendar([]),
      weather: makeCityWeather({
        prefectureCode: 23,
        city: "名古屋",
        areaName: "愛知県西部",
      }),
      observed: null,
      region: { prefCode: 23, city: "名古屋" },
      honmei: { star: 1, name: "一白水星" },
      personalDirections: {
        lucky: ["東", "南東"],
        unlucky: ["北東（五黄殺）", "南西（暗剣殺）"],
      },
    });

    expect(res.weatherText).toBe("名古屋は晴れ時々くもり、15/5℃（降水30%）");
    expect(res.directionFailed).toBe(false);
    expect(res.needsProfileForDirection).toBe(false);
    expect(res.directionText).toBe(
      "あなたの本命星（一白水星）の吉方位は東・南東。避けたい方位は北東（五黄殺）・南西（暗剣殺）",
    );
  });

  it("uses tomorrow temps with 明日 prefix when today temps are omitted", () => {
    const res = buildTodaySpotlight({
      todayJst: "2026-12-05",
      calendar: makeCalendar([]),
      weather: makeCityWeather({
        prefectureCode: 23,
        city: "名古屋",
        today: { date: "2026-12-05", weather: "晴れ" },
        tomorrow: { date: "2026-12-06", weather: "くもり", max: 13, min: 3 },
        pop: undefined,
      }),
      observed: null,
      region: { prefCode: 23, city: "名古屋" },
    });

    expect(res.weatherFailed).toBe(false);
    expect(res.weatherText).toBe("名古屋は晴れ、明日13/3℃");
    expect(res.directionFailed).toBe(false);
    expect(res.needsProfileForDirection).toBe(true);
    expect(res.directionText).toBe(
      "全員に共通の避けたい方位はない。吉方位は本命星で異なる（登録すると表示）",
    );
  });

  it("falls back to observed JMA history when forecast is unavailable", () => {
    const res = buildTodaySpotlight({
      todayJst: "2026-12-05",
      calendar: makeCalendar([]),
      weather: null,
      observed: { date: "2026-12-04", tempMean: 12.3, precip: 0.0 },
      region: { prefCode: 13, city: "東京" },
    });

    expect(res.weatherFailed).toBe(false);
    expect(res.weatherText).toBe(
      "東京の直近の実績（2026-12-04）平均12.3℃、降水0.0mm",
    );
  });

  it("includes only available observed fields", () => {
    const res = buildTodaySpotlight({
      todayJst: "2026-12-05",
      calendar: makeCalendar([]),
      weather: null,
      observed: { date: "2026-12-04", tempMean: 11.5, precip: null },
    });

    expect(res.weatherFailed).toBe(false);
    expect(res.weatherText).toBe("東京の直近の実績（2026-12-04）平均11.5℃");
  });

  it("returns 取得できませんでした when both forecast and observed are missing", () => {
    const res = buildTodaySpotlight({
      todayJst: "2026-12-05",
      calendar: null,
      weather: null,
      observed: null,
    });

    expect(res.weatherFailed).toBe(true);
    expect(res.weatherText).toBe("取得できませんでした");
    expect(res.directionFailed).toBe(true);
    expect(res.directionText).toBe("取得できませんでした");
  });
});
