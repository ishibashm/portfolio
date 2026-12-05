import { afterEach, describe, expect, it, vi } from "vitest";
import {
  __resetHourlyCacheForTests,
  fetchTodayHourly,
  HOURLY_OBS_TTL_SECONDS,
  JMA_AMEDAS_LATEST_TIME_URL,
  JMA_HOURLY_FAIL_REASON,
  jmaAmedasPointUrl,
  parseAmedasPointFile,
  parseForecastPops,
  parseLatestTime,
  pickHourlyObservations,
  resolveAmedasStation,
} from "@/lib/bunseki/hourly/jmaHourly";
import { jmaForecastUrl } from "@/lib/todayWeather/jma";

const TOKYO_PREF = { area: "130010", amedas: "44132" };

const SAMPLE_FORECAST_JSON = [
  {
    publishingOffice: "気象庁",
    reportDatetime: "2026-12-05T05:00:00+09:00",
    timeSeries: [
      {
        timeDefines: ["2026-12-05T05:00:00+09:00", "2026-12-06T00:00:00+09:00"],
        areas: [
          {
            area: { code: "130010", name: "東京地方" },
            weathers: ["晴れ　時々　くもり", "くもり"],
          },
        ],
      },
      {
        timeDefines: [
          "2026-12-05T06:00:00+09:00",
          "2026-12-05T12:00:00+09:00",
          "2026-12-05T18:00:00+09:00",
          "2026-12-06T00:00:00+09:00",
        ],
        areas: [
          {
            area: { code: "130010", name: "東京地方" },
            pops: ["10", "30", "20", "40"],
          },
        ],
      },
      {
        timeDefines: [
          "2026-12-05T00:00:00+09:00",
          "2026-12-05T09:00:00+09:00",
          "2026-12-06T00:00:00+09:00",
          "2026-12-06T09:00:00+09:00",
        ],
        areas: [
          {
            area: { code: "44132", name: "東京" },
            temps: ["6", "14", "5", "13"],
          },
        ],
      },
    ],
  },
];

describe("jmaHourly: resolveAmedasStation & parseLatestTime", () => {
  it("resolves real prefecture AMeDAS codes and falls back to Tokyo (44132) for unknown codes", () => {
    expect(resolveAmedasStation(13).amedas).toBe("44132");
    expect(resolveAmedasStation(27).amedas).toBe("62078");
    expect(resolveAmedasStation(1).amedas).toBe("14163");
    expect(resolveAmedasStation(999).amedas).toBe("44132");
    expect(resolveAmedasStation(0).amedas).toBe("44132");
  });

  it("parses latest_time.txt in JST and rejects malformed strings", () => {
    const parsed = parseLatestTime("2026-12-05T14:20:00+09:00\n");
    expect(parsed).not.toBeNull();
    expect(parsed!.todayJst).toBe("2026-12-05");
    expect(parsed!.hour).toBe(14);
    expect(parsed!.minute).toBe(20);
    expect(parsed!.nowHour).toBeCloseTo(14 + 20 / 60, 5);
    expect(parsed!.isoJst).toBe("2026-12-05T14:20:00+09:00");

    expect(parseLatestTime("")).toBeNull();
    expect(parseLatestTime("not-a-timestamp")).toBeNull();
  });
});

describe("jmaHourly: parseAmedasPointFile & pickHourlyObservations", () => {
  it("parses quality-0 temp and precipitation1h, converting missing or non-zero quality values to null", () => {
    const raw = {
      "20261205000000": { temp: [7.2, 0], precipitation1h: [0, 0] },
      "20261205001000": { temp: [7.1, 0], precipitation1h: [0.5, 0] },
      "20261205010000": { temp: [null, 3], precipitation1h: [1.5, 0] },
      "20261205020000": { temp: [6.8, 2], precipitation1h: [0.5, 4] },
      "20261205030000": { temp: [6.5, 0] },
      badKey: { temp: [10, 0] },
      "20260230000000": { temp: [10, 0] },
    };

    const records = parseAmedasPointFile(raw);
    expect(records).toHaveLength(5);
    expect(records[0]).toMatchObject({
      stamp: "20261205000000",
      date: "2026-12-05",
      hour: 0,
      minute: 0,
      temp: 7.2,
      precipitation1h: 0,
    });
    expect(records[2]).toMatchObject({
      hour: 1,
      temp: null,
      precipitation1h: 1.5,
    });
    expect(records[3]).toMatchObject({
      hour: 2,
      temp: null,
      precipitation1h: null,
    });
    expect(records[4]).toMatchObject({
      hour: 3,
      temp: 6.5,
      precipitation1h: null,
    });

    expect(parseAmedasPointFile(null)).toEqual([]);
    expect(parseAmedasPointFile([])).toEqual([]);
  });

  it("picks only top-of-the-hour observations for todayJst up to latestTime without interpolating gaps", () => {
    const records = parseAmedasPointFile({
      "20261204230000": { temp: [8.0, 0], precipitation1h: [0, 0] },
      "20261205000000": { temp: [7.2, 0], precipitation1h: [0, 0] },
      "20261205001000": { temp: [7.1, 0], precipitation1h: [0.5, 0] },
      "20261205005000": { temp: [6.9, 0], precipitation1h: [0.5, 0] },
      "20261205010000": { temp: [null, 3], precipitation1h: [1.0, 0] },
      // 02:00 is intentionally absent — must not be interpolated
      "20261205030000": { temp: [6.4, 0], precipitation1h: [null, 4] },
      "20261205040000": { temp: [6.0, 0], precipitation1h: [0, 0] },
    });

    const latest = new Date("2026-12-05T03:20:00+09:00");
    const hourly = pickHourlyObservations(records, "2026-12-05", latest);

    expect(hourly.map((h) => h.hour)).toEqual([0, 1, 3]);
    expect(hourly[0]).toMatchObject({ hour: 0, temp: 7.2, precipitation1h: 0 });
    expect(hourly[1]).toMatchObject({
      hour: 1,
      temp: null,
      precipitation1h: 1.0,
    });
    expect(hourly[2]).toMatchObject({
      hour: 3,
      temp: 6.4,
      precipitation1h: null,
    });
  });
});

describe("jmaHourly: parseForecastPops", () => {
  it("extracts published 6-hour PoP bands for todayJst without hourly interpolation", () => {
    const summary = parseForecastPops(
      SAMPLE_FORECAST_JSON,
      TOKYO_PREF,
      "2026-12-05",
    );
    expect(summary).not.toBeNull();
    expect(summary!.date).toBe("2026-12-05");
    expect(summary!.areaName).toBe("東京地方");
    expect(summary!.pops).toEqual([
      { startHour: 6, endHour: 12, pop: 10 },
      { startHour: 12, endHour: 18, pop: 30 },
      { startHour: 18, endHour: 24, pop: 20 },
    ]);
    // 05:00発表では00:00の最低気温は発表済み経過扱い（parseJmaForecast仕様）なので null、最高は 14
    expect(summary!.tempMax).toBe(14);
    expect(summary!.tempMin).toBeNull();
  });

  it("preserves both tempMin and tempMax when reportDatetime is before 00:00", () => {
    const eveningReport = [
      {
        ...SAMPLE_FORECAST_JSON[0],
        reportDatetime: "2026-12-04T17:00:00+09:00",
      },
    ];
    const summary = parseForecastPops(eveningReport, TOKYO_PREF, "2026-12-05");
    expect(summary).not.toBeNull();
    expect(summary!.tempMin).toBe(6);
    expect(summary!.tempMax).toBe(14);
  });

  it("returns null on invalid JSON or non-matching date", () => {
    expect(parseForecastPops(null, TOKYO_PREF, "2026-12-05")).toBeNull();
    expect(parseForecastPops({}, TOKYO_PREF, "2026-12-05")).toBeNull();
    expect(
      parseForecastPops(SAMPLE_FORECAST_JSON, TOKYO_PREF, "2026-12-10"),
    ).toBeNull();
  });
});

describe("jmaHourly: fetchTodayHourly (mocked fetchImpl)", () => {
  afterEach(() => {
    __resetHourlyCacheForTests();
  });

  it("fetches latest_time, 3-hour AMeDAS blocks up to now, and prefecture forecast", async () => {
    const requestedUrls: string[] = [];
    const block00 = {
      "20261205000000": { temp: [7.0, 0], precipitation1h: [0, 0] },
      "20261205001000": { temp: [6.9, 0], precipitation1h: [0, 0] },
      "20261205010000": { temp: [6.8, 0], precipitation1h: [0, 0] },
      "20261205020000": { temp: [6.5, 0], precipitation1h: [0.5, 0] },
    };
    const block03 = {
      "20261205030000": { temp: [6.2, 0], precipitation1h: [1.0, 0] },
      "20261205040000": { temp: [6.0, 0], precipitation1h: [0, 0] },
      "20261205050000": { temp: [6.1, 0], precipitation1h: [0, 0] },
    };
    const block06 = {
      "20261205060000": { temp: [6.5, 0], precipitation1h: [0, 0] },
      "20261205070000": { temp: [7.8, 0], precipitation1h: [0, 0] },
      "20261205080000": { temp: [9.5, 0], precipitation1h: [0, 0] },
    };

    const mockFetch: typeof fetch = vi.fn(async (input) => {
      const url = String(input);
      requestedUrls.push(url);
      if (url === JMA_AMEDAS_LATEST_TIME_URL) {
        return new Response("2026-12-05T07:30:00+09:00\n", { status: 200 });
      }
      if (url === jmaAmedasPointUrl("44132", "20261205", 0)) {
        return new Response(JSON.stringify(block00), { status: 200 });
      }
      if (url === jmaAmedasPointUrl("44132", "20261205", 3)) {
        return new Response(JSON.stringify(block03), { status: 200 });
      }
      if (url === jmaAmedasPointUrl("44132", "20261205", 6)) {
        return new Response(JSON.stringify(block06), { status: 200 });
      }
      if (url === jmaForecastUrl("130000")) {
        return new Response(JSON.stringify(SAMPLE_FORECAST_JSON), {
          status: 200,
        });
      }
      return new Response("not found", { status: 404 });
    });

    let clock = 1_700_000_000_000;
    const res = await fetchTodayHourly({
      prefCode: 13,
      fetchImpl: mockFetch,
      now: () => clock,
    });

    expect(res.ok).toBe(true);
    expect(res.error).toBeNull();
    expect(res.data).not.toBeNull();
    expect(res.data!.date).toBe("2026-12-05");
    expect(res.data!.amedasCode).toBe("44132");
    expect(res.data!.nowHour).toBeCloseTo(7.5, 5);
    // 08:00 is after latest_time (07:30) and must not be included
    expect(res.data!.observations.map((o) => o.hour)).toEqual([
      0, 1, 2, 3, 4, 5, 6, 7,
    ]);
    expect(res.data!.forecast?.pops).toHaveLength(3);
    expect(requestedUrls).toHaveLength(5);

    // Within 10 min TTL: served from cache without calling fetch again
    clock += (HOURLY_OBS_TTL_SECONDS - 10) * 1000;
    const cachedRes = await fetchTodayHourly({
      prefCode: 13,
      fetchImpl: mockFetch,
      now: () => clock,
    });
    expect(cachedRes.ok).toBe(true);
    expect(requestedUrls).toHaveLength(5);

    // Past TTL: re-fetches
    clock += 20 * 1000;
    const refreshed = await fetchTodayHourly({
      prefCode: 13,
      fetchImpl: mockFetch,
      now: () => clock,
    });
    expect(refreshed.ok).toBe(true);
    expect(requestedUrls).toHaveLength(10);
  });

  it("returns null and 取得できませんでした when latest_time fetch fails", async () => {
    const mockFetch: typeof fetch = vi.fn(async () => {
      return new Response("error", { status: 500 });
    });

    const res = await fetchTodayHourly({
      prefCode: 13,
      fetchImpl: mockFetch,
    });

    expect(res.ok).toBe(false);
    expect(res.data).toBeNull();
    expect(res.error).toBe(JMA_HOURLY_FAIL_REASON);
  });

  it("returns null and 取得できませんでした when network throws", async () => {
    const mockFetch: typeof fetch = vi.fn(async () => {
      throw new Error("network down");
    });

    const res = await fetchTodayHourly({
      prefCode: 27,
      fetchImpl: mockFetch,
    });

    expect(res.ok).toBe(false);
    expect(res.data).toBeNull();
    expect(res.error).toBe("取得できませんでした");
  });

  it("returns null and 取得できませんでした when all point files and forecast fail", async () => {
    const mockFetch: typeof fetch = vi.fn(async (input) => {
      if (String(input) === JMA_AMEDAS_LATEST_TIME_URL) {
        return new Response("2026-12-05T05:10:00+09:00", { status: 200 });
      }
      return new Response("fail", { status: 502 });
    });

    const res = await fetchTodayHourly({
      prefCode: 13,
      fetchImpl: mockFetch,
    });

    expect(res.ok).toBe(false);
    expect(res.data).toBeNull();
    expect(res.error).toBe("取得できませんでした");
  });

  it("keeps observed hours when forecast fails (partial graceful degradation)", async () => {
    const mockFetch: typeof fetch = vi.fn(async (input) => {
      const url = String(input);
      if (url === JMA_AMEDAS_LATEST_TIME_URL) {
        return new Response("2026-12-05T02:10:00+09:00", { status: 200 });
      }
      if (url === jmaAmedasPointUrl("44132", "20261205", 0)) {
        return new Response(
          JSON.stringify({
            "20261205000000": { temp: [7.5, 0], precipitation1h: [0, 0] },
            "20261205010000": { temp: [7.1, 0], precipitation1h: [0, 0] },
          }),
          { status: 200 },
        );
      }
      return new Response("forecast error", { status: 503 });
    });

    const res = await fetchTodayHourly({
      prefCode: 13,
      fetchImpl: mockFetch,
    });

    expect(res.ok).toBe(true);
    expect(res.data!.observations).toHaveLength(2);
    expect(res.data!.forecast).toBeNull();
  });
});
