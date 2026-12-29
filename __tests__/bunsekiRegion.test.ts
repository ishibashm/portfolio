import { describe, expect, it, vi } from "vitest";

import {
  DEFAULT_PREF_CODE,
  ETRN_STATION_OF_PREF,
  HOUSING_SCOPE_OF_PREF,
  WATCHER_REGIONS,
  parsePrefParam,
  prefCodeFromLatLon,
  resolveRegion,
  watcherRegionOfPref,
} from "@/lib/bunseki/region";
import { getPrefWeather } from "@/lib/todayWeather/prefForecast";

describe("bunseki/region", () => {
  it("parsePrefParam accepts 1..47 integers including zero-padded strings and rejects invalid inputs", () => {
    expect(parsePrefParam("13")).toBe(13);
    expect(parsePrefParam("01")).toBe(1);
    expect(parsePrefParam("1")).toBe(1);
    expect(parsePrefParam("47")).toBe(47);
    expect(parsePrefParam("48")).toBeNull();
    expect(parsePrefParam("0")).toBeNull();
    expect(parsePrefParam("abc")).toBeNull();
    expect(parsePrefParam(["13"])).toBeNull();
    expect(parsePrefParam(undefined)).toBeNull();
  });

  it("resolveRegion prioritizes registered > query > default (Tokyo 13)", () => {
    expect(DEFAULT_PREF_CODE).toBe(13);

    expect(resolveRegion({ registeredPrefCode: 27, queryPref: "23" })).toEqual({
      prefCode: 27,
      prefName: "大阪府",
      city: "大阪",
      source: "registered",
    });

    expect(resolveRegion({ registeredPrefCode: 99, queryPref: "23" })).toEqual({
      prefCode: 23,
      prefName: "愛知県",
      city: "名古屋",
      source: "query",
    });

    expect(
      resolveRegion({ registeredPrefCode: null, queryPref: "invalid" }),
    ).toEqual({
      prefCode: 13,
      prefName: "東京都",
      city: "東京",
      source: "default",
    });

    expect(resolveRegion({})).toEqual({
      prefCode: 13,
      prefName: "東京都",
      city: "東京",
      source: "default",
    });
  });

  it("prefCodeFromLatLon resolves Tokyo, Nagoya, Naha and returns null over ocean", () => {
    // 東京駅
    expect(prefCodeFromLatLon(35.6812, 139.7671)).toBe(13);
    // 名古屋駅
    expect(prefCodeFromLatLon(35.1709, 136.8815)).toBe(23);
    // 那覇
    expect(prefCodeFromLatLon(26.2124, 127.6809)).toBe(47);
    // 太平洋上（遠すぎる点）
    expect(prefCodeFromLatLon(20.0, 150.0)).toBeNull();
  });

  it("WATCHER_REGIONS has 12 regions covering all 47 prefectures exactly once", () => {
    expect(WATCHER_REGIONS).toHaveLength(12);
    const seen = new Set<number>();
    for (const r of WATCHER_REGIONS) {
      for (const code of r.prefCodes) {
        expect(seen.has(code)).toBe(false);
        seen.add(code);
      }
    }
    expect(seen.size).toBe(47);
    for (let code = 1; code <= 47; code++) {
      expect(seen.has(code)).toBe(true);
    }
    expect(watcherRegionOfPref(13).key).toBe("minamikanto");
    expect(watcherRegionOfPref(23).key).toBe("tokai");
  });

  it("HOUSING_SCOPE_OF_PREF covers all 47 prefectures with expected scopes", () => {
    for (let code = 1; code <= 47; code++) {
      expect(HOUSING_SCOPE_OF_PREF[code]).toBeDefined();
    }
    expect(HOUSING_SCOPE_OF_PREF[13]).toEqual({
      scope: "pref",
      label: "東京都",
    });
    expect(HOUSING_SCOPE_OF_PREF[23]).toEqual({
      scope: "pref",
      label: "愛知県",
    });
    expect(HOUSING_SCOPE_OF_PREF[27]).toEqual({
      scope: "pref",
      label: "大阪府",
    });
    expect(HOUSING_SCOPE_OF_PREF[11]).toEqual({
      scope: "region",
      label: "南関東圏",
    });
    expect(HOUSING_SCOPE_OF_PREF[32]).toEqual({
      scope: "region",
      label: "中国地方",
    });
  });

  it("ETRN_STATION_OF_PREF has 47 unique stations", () => {
    const keys = Object.keys(ETRN_STATION_OF_PREF).map(Number);
    expect(keys).toHaveLength(47);
    const blocks = new Set<number>();
    for (let code = 1; code <= 47; code++) {
      const st = ETRN_STATION_OF_PREF[code];
      expect(st).toBeDefined();
      expect(blocks.has(st.block)).toBe(false);
      blocks.add(st.block);
    }
    expect(ETRN_STATION_OF_PREF[13]).toEqual({
      prec: 44,
      block: 47662,
      station: "東京",
    });
  });
});

describe("todayWeather/prefForecast", () => {
  it("parses JMA prefecture forecast JSON for Tokyo (13)", async () => {
    const jmaFixture = [
      {
        reportDatetime: "2026-12-05T05:00:00+09:00",
        timeSeries: [
          {
            timeDefines: [
              "2026-12-05T05:00:00+09:00",
              "2026-12-06T00:00:00+09:00",
            ],
            areas: [
              {
                area: { name: "東京地方", code: "130010" },
                weatherCodes: ["100", "200"],
                weathers: ["晴れ", "くもり"],
              },
            ],
          },
          {
            timeDefines: [
              "2026-12-05T06:00:00+09:00",
              "2026-12-05T12:00:00+09:00",
              "2026-12-05T18:00:00+09:00",
            ],
            areas: [
              {
                area: { name: "東京地方", code: "130010" },
                pops: ["10", "30", "20"],
              },
            ],
          },
          {
            timeDefines: [
              "2026-12-05T09:00:00+09:00",
              "2026-12-05T00:00:00+09:00",
              "2026-12-06T00:00:00+09:00",
              "2026-12-06T09:00:00+09:00",
            ],
            areas: [
              {
                area: { name: "東京", code: "44132" },
                temps: ["14", "6", "5", "13"],
              },
            ],
          },
        ],
      },
    ];

    const fetchImpl = vi.fn(async () => {
      return new Response(JSON.stringify(jmaFixture), { status: 200 });
    }) as unknown as typeof fetch;

    const now = new Date("2026-12-05T08:00:00+09:00");
    const weather = await getPrefWeather(13, fetchImpl, now);
    expect(weather).not.toBeNull();
    expect(weather?.city).toBe("東京");
    expect(weather?.prefectureCode).toBe(13);
    expect(weather?.areaName).toBe("東京地方");
    expect(weather?.pop).toBe(30);
    expect(weather?.today?.date).toBe("2026-12-05");
    expect(weather?.today?.max).toBe(14);
    expect(weather?.tomorrow?.min).toBe(5);
    expect(weather?.tomorrow?.max).toBe(13);
  });

  it("returns null on invalid prefCode or fetch failure", async () => {
    expect(await getPrefWeather(99)).toBeNull();
    const failFetch = vi.fn(
      async () => new Response("error", { status: 500 }),
    ) as unknown as typeof fetch;
    expect(await getPrefWeather(14, failFetch)).toBeNull();
  });
});
