import fs from "node:fs";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { __resetMarketCacheForTests } from "@/lib/bunseki/marketSources";
import {
  MLIT_HOUSING_PAGE_URL,
  SOURCE_INFO,
  fetchMlitHousing,
  findMlitHousingXlsxUrl,
  housingForPref,
  yoyPercentile,
} from "@/lib/bunseki/mlitHousing";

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

describe("mlitHousing", () => {
  it("finds the latest residential housing xlsx link from real MLIT HTML", () => {
    const html = readFixture("mlit-housing-page.html").toString("utf8");
    const url = findMlitHousingXlsxUrl(html, MLIT_HOUSING_PAGE_URL);
    expect(url).toBe(
      "https://www.mlit.go.jp/totikensangyo/content/001473668.xlsx",
    );
  });

  it("returns null when HTML has no housing xlsx link or only errata", () => {
    expect(findMlitHousingXlsxUrl("<html><body>no table</body></html>")).toBe(
      null,
    );
    const errataOnly = `
      <table><tr>
        <td>(正誤表)不動産価格指数(住宅)_4月30日公表分</td>
        <td><a href="/totikensangyo/content/001742351.xlsx">Excel</a></td>
      </tr></table>
    `;
    expect(findMlitHousingXlsxUrl(errataOnly)).toBeNull();
  });

  it("parses all 6 series from real MLIT fixture and matches expected values", async () => {
    const htmlBuf = readFixture("mlit-housing-page.html");
    const xlsxBuf = readFixture("mlit-housing-sample.xlsx");

    const mockFetch = vi.fn(async (input: string | URL | Request) => {
      const url =
        typeof input === "string"
          ? input
          : input instanceof URL
            ? input.href
            : input.url;
      if (url === MLIT_HOUSING_PAGE_URL) {
        return new Response(new Uint8Array(htmlBuf), { status: 200 });
      }
      if (url.endsWith("/001473668.xlsx")) {
        return new Response(new Uint8Array(xlsxBuf), { status: 200 });
      }
      return new Response("not found", { status: 404 });
    });
    vi.stubGlobal("fetch", mockFetch);

    const fixedNow = () => Date.parse("2026-12-05T03:00:00.000Z");
    const res = await fetchMlitHousing(fixedNow);
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.data.baseLabel).toBe("2010年平均=100");
    expect(res.data.from).toBe("2023-05-01");
    expect(res.data.to).toBe("2026-04-01");
    expect(res.data.fetchedAt).toBe("2026-12-05T03:00:00.000Z");

    // 全国・住宅総合
    const natTotal = res.data.series.national.total;
    expect(natTotal.n).toBe(36);
    expect(natTotal.latest.date).toBe("2026-04-01");
    expect(natTotal.latest.value).toBeCloseTo(149.134538, 5);
    expect(natTotal.latestYoyPct).toBeCloseTo(5.129351, 4);
    expect(natTotal.yoy.sampleCount).toBe(24);
    expect(natTotal.yoy.percentile).toBeCloseTo(89.5833, 3);

    // 全国・マンション
    const natCondo = res.data.series.national.condo;
    expect(natCondo.latest.value).toBeCloseTo(233.824381, 5);
    expect(natCondo.latestYoyPct).toBeCloseTo(10.641352, 4);
    expect(natCondo.yoy.percentile).toBeCloseTo(97.9167, 3);

    // 愛知県・住宅総合 / マンション
    expect(res.data.series.aichi.total.latest.value).toBeCloseTo(129.430509, 5);
    expect(res.data.series.aichi.total.latestYoyPct).toBeCloseTo(6.285458, 4);
    expect(res.data.series.aichi.condo.latest.value).toBeCloseTo(213.175974, 5);
    expect(res.data.series.aichi.condo.latestYoyPct).toBeCloseTo(11.869619, 4);
    expect(res.data.series.aichi.condo.yoy.percentile).toBeCloseTo(93.75, 3);

    // 名古屋圏・住宅総合 / マンション
    expect(res.data.series.nagoya.total.latest.value).toBeCloseTo(
      124.028929,
      5,
    );
    expect(res.data.series.nagoya.condo.latest.value).toBeCloseTo(
      206.004598,
      5,
    );
    expect(res.data.series.nagoya.condo.latestYoyPct).toBeCloseTo(15.201786, 4);

    // byScope / housingForPref
    expect(housingForPref(res.data, 23).scope).toBe("pref");
    expect(housingForPref(res.data, 23).label).toBe("愛知県");
    // 縮小fixtureに東京都・南関東圏・中国地方が無い場合は全国にフォールバック
    expect(housingForPref(res.data, 13).scope).toBe("national");
    expect(housingForPref(res.data, 13).label).toBe("全国");

    // byScope に地域系列がある場合は pref / region を返す
    const withMoreScopes = {
      ...res.data,
      byScope: {
        ...res.data.byScope,
        東京都: res.data.series.aichi,
        南関東圏: res.data.series.nagoya,
        中国地方: res.data.series.national,
      },
    };
    expect(housingForPref(withMoreScopes, 13)).toMatchObject({
      scope: "pref",
      label: "東京都",
    });
    expect(housingForPref(withMoreScopes, 11)).toMatchObject({
      scope: "region",
      label: "南関東圏",
    });
    expect(housingForPref(withMoreScopes, 32)).toMatchObject({
      scope: "region",
      label: "中国地方",
    });

    // 2nd call hits cache without extra fetches
    const res2 = await fetchMlitHousing(fixedNow);
    expect(res2.ok).toBe(true);
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it("computes yoyPercentile safely when fewer than 13 months exist", () => {
    const p = yoyPercentile([
      { date: "2025-01-01", value: 100 },
      { date: "2025-02-01", value: 101 },
    ]);
    expect(p.sampleCount).toBe(0);
    expect(p.latestYoyPct).toBeNull();
    expect(p.percentile).toBeNull();
  });

  it("returns ok:false when HTML link is missing, xlsx is broken, or HTTP fails", async () => {
    // 1) HTML without link
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("<html>empty</html>", { status: 200 })),
    );
    expect(await fetchMlitHousing()).toEqual({
      ok: false,
      reason: "取得できませんでした",
    });

    // 2) Broken xlsx
    __resetMarketCacheForTests();
    const htmlBuf = readFixture("mlit-housing-page.html");
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL | Request) => {
        const url =
          typeof input === "string"
            ? input
            : input instanceof URL
              ? input.href
              : input.url;
        if (url === MLIT_HOUSING_PAGE_URL) {
          return new Response(new Uint8Array(htmlBuf), { status: 200 });
        }
        return new Response("broken-bytes", { status: 200 });
      }),
    );
    expect(await fetchMlitHousing()).toEqual({
      ok: false,
      reason: "取得できませんでした",
    });

    // 3) HTTP 500
    __resetMarketCacheForTests();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("error", { status: 500 })),
    );
    expect(await fetchMlitHousing()).toEqual({
      ok: false,
      reason: "取得できませんでした",
    });
  });

  it("has https SOURCE_INFO URLs and PDL1.0 attribution", () => {
    expect(SOURCE_INFO.url.startsWith("https://")).toBe(true);
    expect(SOURCE_INFO.termsUrl.startsWith("https://")).toBe(true);
    expect(SOURCE_INFO.termsLabel).toContain("PDL1.0");
    expect(SOURCE_INFO.note).toContain("国土交通省");
  });
});
