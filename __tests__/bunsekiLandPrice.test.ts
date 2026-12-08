import fs from "node:fs";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  SOURCE_INFO,
  fetchAichiLandPrice,
  fetchLandPrice,
  landPriceZipUrl,
} from "@/lib/bunseki/landPrice";
import { __resetMarketCacheForTests } from "@/lib/bunseki/marketSources";

const FIXTURES_DIR = path.join(__dirname, "fixtures", "bunseki");

function readFixture(name: string): Buffer {
  return fs.readFileSync(path.join(FIXTURES_DIR, name));
}

beforeEach(() => {
  __resetMarketCacheForTests();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("landPrice", () => {
  it("builds KSJ L02 download URLs for Aichi (23)", () => {
    expect(landPriceZipUrl(2026)).toBe(
      "https://nlftp.mlit.go.jp/ksj/gml/data/L02/L02-26/L02-26_23_GML.zip",
    );
    expect(landPriceZipUrl(2022)).toBe(
      "https://nlftp.mlit.go.jp/ksj/gml/data/L02/L02-22/L02-22_23_GML.zip",
    );
  });

  it("aggregates real Aichi and Nagoya residential points and excludes non-continuing sites from YoY", async () => {
    const zip26 = readFixture("land-price-aichi-2026.zip");
    const zip25 = readFixture("land-price-aichi-2025.zip");

    const mockFetch = vi.fn(async (input: string | URL | Request) => {
      const url =
        typeof input === "string"
          ? input
          : input instanceof URL
            ? input.href
            : input.url;
      if (url.includes("L02-26_23_GML.zip")) {
        return new Response(new Uint8Array(zip26), { status: 200 });
      }
      if (url.includes("L02-25_23_GML.zip")) {
        return new Response(new Uint8Array(zip25), { status: 200 });
      }
      return new Response("not found", { status: 404 });
    });
    vi.stubGlobal("fetch", mockFetch);

    const now = new Date("2026-12-05T10:00:00+09:00");
    const res = await fetchAichiLandPrice(now, 5);
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.data.prefCode).toBe(23);
    expect(res.data.prefName).toBe("愛知県");
    expect(res.data.yearCount).toBe(2);
    expect(res.data.fromYear).toBe(2025);
    expect(res.data.toYear).toBe(2026);
    expect(res.data.from).toBe("2025-07-01");
    expect(res.data.to).toBe("2026-07-01");
    expect(res.data.fetchedAt).toBe(now.toISOString());

    // 2025 fixture expected values
    const y2025 = res.data.years[0];
    expect(y2025.year).toBe(2025);
    expect(y2025.pref.n).toBe(32);
    expect(y2025.pref.medianPriceYenPerSqm).toBe(113500);
    expect(y2025.pref.yoyCount).toBe(30); // excludes L02_008=4 new sites
    expect(y2025.pref.meanYoyPct).toBeCloseTo(1.773333, 4);
    expect(y2025.pref.medianYoyPct).toBeCloseTo(0.85, 4);

    expect(y2025.nagoya?.n).toBe(15);
    expect(y2025.nagoya?.medianPriceYenPerSqm).toBe(295000);
    expect(y2025.nagoya?.yoyCount).toBe(15);
    expect(y2025.nagoya?.meanYoyPct).toBeCloseTo(3.313333, 4);
    expect(y2025.nagoya?.medianYoyPct).toBeCloseTo(2.8, 4);

    // 2026 fixture expected values
    const y2026 = res.data.years[1];
    expect(y2026.year).toBe(2026);
    expect(y2026.pref.n).toBe(33);
    expect(y2026.pref.medianPriceYenPerSqm).toBe(115000);
    expect(y2026.pref.yoyCount).toBe(30); // excludes L02_008=4 new sites
    expect(y2026.pref.meanYoyPct).toBeCloseTo(2.113333, 4);
    expect(y2026.pref.medianYoyPct).toBeCloseTo(0.7, 4);

    expect(y2026.nagoya?.n).toBe(16);
    expect(y2026.nagoya?.medianPriceYenPerSqm).toBe(323500);
    expect(y2026.nagoya?.yoyCount).toBe(15);
    expect(y2026.nagoya?.meanYoyPct).toBeCloseTo(4.0, 4);
    expect(y2026.nagoya?.medianYoyPct).toBeCloseTo(4.2, 4);

    // AnnualPoint series shape
    expect(res.data.pref.priceMedian).toEqual([
      { year: 2025, value: 113500, n: 32 },
      { year: 2026, value: 115000, n: 33 },
    ]);
    expect(res.data.nagoya?.yoyMedian).toHaveLength(2);

    // 2nd call hits cache without extra fetches
    const callsAfterFirst = mockFetch.mock.calls.length;
    const res2 = await fetchAichiLandPrice(now, 5);
    expect(res2.ok).toBe(true);
    expect(mockFetch).toHaveBeenCalledTimes(callsAfterFirst);
  });

  it("returns ok:false when all years fail or ZIP is broken", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("error", { status: 500 })),
    );
    const now = new Date("2026-12-05T10:00:00+09:00");
    expect(await fetchAichiLandPrice(now, 3)).toEqual({
      ok: false,
      reason: "取得できませんでした",
    });

    __resetMarketCacheForTests();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("not-a-zip", { status: 200 })),
    );
    expect(await fetchAichiLandPrice(now, 3)).toEqual({
      ok: false,
      reason: "取得できませんでした",
    });
  });

  it("fetches non-Aichi prefecture with nagoya=null and separate cache key", async () => {
    const zip26 = readFixture("land-price-aichi-2026.zip");
    const mockFetch = vi.fn(async (input: string | URL | Request) => {
      const url =
        typeof input === "string"
          ? input
          : input instanceof URL
            ? input.href
            : input.url;
      if (url.includes("L02-26_13_GML.zip")) {
        return new Response(new Uint8Array(zip26), { status: 200 });
      }
      return new Response("not found", { status: 404 });
    });
    vi.stubGlobal("fetch", mockFetch);

    const now = new Date("2026-12-05T10:00:00+09:00");
    const res = await fetchLandPrice(13, now, 3);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.prefCode).toBe(13);
    expect(res.data.prefName).toBe("東京都");
    expect(res.data.source.name).toContain("東京都");
    expect(res.data.nagoya).toBeNull();
    expect(res.data.years[0].nagoya).toBeNull();
    expect(res.data.pref.priceMedian).toHaveLength(1);
  });

  it("has https SOURCE_INFO URLs and notes the July 1 survey date", () => {
    expect(SOURCE_INFO.url.startsWith("https://")).toBe(true);
    expect(SOURCE_INFO.termsUrl).toBe(
      "https://nlftp.mlit.go.jp/ksj/other/agreement.html",
    );
    expect(SOURCE_INFO.note).toContain("7月1日");
    expect(SOURCE_INFO.note).toContain("国土数値情報");
  });
});
