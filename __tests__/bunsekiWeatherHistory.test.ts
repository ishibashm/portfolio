import fs from "node:fs";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { __resetMarketCacheForTests } from "@/lib/bunseki/marketSources";
import {
  WEATHER_HISTORY_SOURCE,
  etrnDailyUrl,
  fetchDailyWeather,
  fetchNagoyaDailyWeather,
  parseEtrnDailyHtml,
  weatherHistorySource,
} from "@/lib/bunseki/weatherHistory";

const FIXTURE_PATH = path.join(
  __dirname,
  "fixtures",
  "bunseki",
  "jma-etrn-nagoya-2026-11.html",
);

beforeEach(() => {
  __resetMarketCacheForTests();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("weatherHistory", () => {
  it("parses real JMA ETRN HTML fixture for Nagoya 2026-11", () => {
    const html = fs.readFileSync(FIXTURE_PATH, "utf8");
    const days = parseEtrnDailyHtml(html, 2026, 11);

    expect(days).toHaveLength(30);

    const nov1 = days.find((d) => d.date === "2026-11-01");
    expect(nov1).toEqual({
      date: "2026-11-01",
      tempMean: 15.5,
      tempMax: 21.0,
      tempMin: 10.9,
      precip: 0,
    });

    const nov2 = days.find((d) => d.date === "2026-11-02");
    expect(nov2).toMatchObject({
      date: "2026-11-02",
      precip: 6.5,
      tempMean: 14.1,
    });
  });

  it("handles quasi-normal ')', missing ']', '×', '///', '#', and '--' values", () => {
    const html = `
      <tr class="mtx"><td>1</td><td>1010</td><td>1015</td><td>--</td><td>--</td><td>--</td><td>12.3 )</td><td>18.0)</td><td>7.5 ]</td></tr>
      <tr class="mtx"><td>2</td><td>1010</td><td>1015</td><td>0.5)</td><td>--</td><td>--</td><td>--</td><td>×</td><td>///</td></tr>
      <tr class="mtx"><td>3</td><td>1010</td><td>1015</td><td>#</td><td>--</td><td>--</td><td></td><td>10.0</td><td>5.0</td></tr>
    `;
    const days = parseEtrnDailyHtml(html, 2026, 11);
    expect(days).toEqual([
      {
        date: "2026-11-01",
        tempMean: 12.3,
        tempMax: 18.0,
        tempMin: null,
        precip: 0,
      },
      {
        date: "2026-11-02",
        tempMean: null,
        tempMax: null,
        tempMin: null,
        precip: 0.5,
      },
      {
        date: "2026-11-03",
        tempMean: null,
        tempMax: 10.0,
        tempMin: 5.0,
        precip: null,
      },
    ]);
  });

  it("fetches months with partial failure handling and excludes today/future", async () => {
    const html = fs.readFileSync(FIXTURE_PATH, "utf8");
    const mockFetch = vi.fn(async (input: string | URL | Request) => {
      const url =
        typeof input === "string"
          ? input
          : input instanceof URL
            ? input.href
            : input.url;
      if (url.includes("year=2026&month=11")) {
        return new Response(html, { status: 200 });
      }
      return new Response("error", { status: 500 });
    });
    vi.stubGlobal("fetch", mockFetch);

    const now = new Date("2026-11-10T10:00:00+09:00");
    const res = await fetchNagoyaDailyWeather("2026-10-25", "2026-11-15", now);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.missingMonths).toEqual(["2026-10"]);
      expect(res.data.days).toHaveLength(9); // Nov 1..9 (< Nov 10)
      expect(res.data.days[0].date).toBe("2026-11-01");
      expect(res.data.days[res.data.days.length - 1].date).toBe("2026-11-09");
    }
    expect(WEATHER_HISTORY_SOURCE.attribution).toContain("気象庁ホームページ");
  });

  it("returns ok:false when all months fail", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("error", { status: 500 })),
    );
    const now = new Date("2026-12-05T10:00:00+09:00");
    const res = await fetchNagoyaDailyWeather("2026-11-01", "2026-11-10", now);
    expect(res).toEqual({ ok: false, reason: "取得できませんでした" });
  });

  it("supports per-prefecture URLs, source metadata, and fetchDailyWeather(13)", async () => {
    expect(etrnDailyUrl(2026, 11)).toContain("prec_no=51&block_no=47636");
    expect(etrnDailyUrl(2026, 11, 44, 47662)).toContain(
      "prec_no=44&block_no=47662",
    );

    const tokyoSource = weatherHistorySource(13);
    expect(tokyoSource.name).toContain("東京");
    expect(tokyoSource.attribution).toContain("東京");
    expect(tokyoSource.url).toContain("prec_no=44&block_no=47662");

    const html = fs.readFileSync(FIXTURE_PATH, "utf8");
    const mockFetch = vi.fn(async (input: string | URL | Request) => {
      const url =
        typeof input === "string"
          ? input
          : input instanceof URL
            ? input.href
            : input.url;
      if (url.includes("prec_no=44&block_no=47662")) {
        return new Response(html, { status: 200 });
      }
      return new Response("not found", { status: 404 });
    });
    vi.stubGlobal("fetch", mockFetch);

    const now = new Date("2026-11-10T10:00:00+09:00");
    const res = await fetchDailyWeather(13, "2026-11-01", "2026-11-05", now);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.days).toHaveLength(5);
    }
  });
});
