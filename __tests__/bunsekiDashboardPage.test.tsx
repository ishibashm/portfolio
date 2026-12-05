import fs from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import BunsekiDashboardPage from "@/app/bunseki/page";
import { cpAnxW, formatOneDecimal } from "@/lib/bunseki/cpAnxW";
import { parseCftcJson } from "@/lib/bunseki/marketParsers";
import { __resetMarketCacheForTests } from "@/lib/bunseki/marketSources";
import { __resetFetchJsonCacheForTest } from "@/lib/todayWeather/fetchJson";

const FIXTURES_DIR = path.join(__dirname, "fixtures", "bunseki");
const ROOT = process.cwd();

function fixtureBuffer(name: string): Buffer {
  return fs.readFileSync(path.join(FIXTURES_DIR, name));
}

const JMA_NATIONAL_FIXTURE = [
  {
    officeCode: "130000",
    name: "気象庁",
    srf: {
      reportDatetime: "2026-12-05T05:00:00+09:00",
      timeSeries: [
        {
          timeDefines: [
            "2026-12-05T05:00:00+09:00",
            "2026-12-06T00:00:00+09:00",
          ],
          areas: {
            area: { name: "東京地方" },
            weathers: ["晴れ　時々　くもり", "くもり"],
          },
        },
        {
          timeDefines: [
            "2026-12-05T06:00:00+09:00",
            "2026-12-05T12:00:00+09:00",
            "2026-12-05T18:00:00+09:00",
          ],
          areas: { pops: ["10", "20", "10"] },
        },
        {
          timeDefines: [
            "2026-12-05T00:00:00+09:00",
            "2026-12-05T09:00:00+09:00",
          ],
          areas: { temps: ["6", "14"] },
        },
      ],
    },
  },
  {
    officeCode: "230000",
    name: "名古屋地方気象台",
    srf: {
      reportDatetime: "2026-12-05T05:00:00+09:00",
      timeSeries: [
        {
          timeDefines: [
            "2026-12-05T05:00:00+09:00",
            "2026-12-06T00:00:00+09:00",
          ],
          areas: {
            area: { name: "愛知県西部" },
            weathers: ["晴れ", "くもり　時々　晴れ"],
          },
        },
        {
          timeDefines: [
            "2026-12-05T06:00:00+09:00",
            "2026-12-05T12:00:00+09:00",
            "2026-12-05T18:00:00+09:00",
          ],
          areas: { pops: ["0", "10", "10"] },
        },
        {
          timeDefines: [
            "2026-12-05T00:00:00+09:00",
            "2026-12-05T09:00:00+09:00",
          ],
          areas: { temps: ["5", "15"] },
        },
      ],
    },
  },
];

function makeFixtureFetch() {
  const h10 = fixtureBuffer("fed-h10.csv");
  const h10History = fixtureBuffer("fed-h10-history-jpy.csv");
  const h15 = fixtureBuffer("fed-h15.csv");
  const mofAll = fixtureBuffer("mof-jgbcm.csv");
  const mofCur = fixtureBuffer("mof-jgbcm-current.csv");
  const cftc = fixtureBuffer("cftc.json");

  return vi.fn(async (input: string | URL | Request) => {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : input.url;

    if (url.includes("jma.go.jp/bosai/forecast/data/forecast/010000.json")) {
      return new Response(JSON.stringify(JMA_NATIONAL_FIXTURE), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    if (url.includes("federalreserve.gov")) {
      if (url.includes("rel=H10") && url.includes("lastobs=&from=")) {
        return new Response(new Uint8Array(h10History), { status: 200 });
      }
      if (url.includes("rel=H10")) {
        return new Response(new Uint8Array(h10), { status: 200 });
      }
      if (url.includes("rel=H15")) {
        return new Response(new Uint8Array(h15), { status: 200 });
      }
    }
    if (url.includes("jgbcm_all.csv")) {
      return new Response(new Uint8Array(mofAll), { status: 200 });
    }
    if (url.includes("jgbcm.csv")) {
      return new Response(new Uint8Array(mofCur), { status: 200 });
    }
    if (url.includes("publicreporting.cftc.gov")) {
      return new Response(new Uint8Array(cftc), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    return new Response("not found", { status: 404 });
  });
}

beforeEach(() => {
  __resetMarketCacheForTests();
  __resetFetchJsonCacheForTest();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-05T10:00:00+09:00"));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("BunsekiDashboardPage", () => {
  it("renders all 4 dashboard groups, market tiles, weather, calendar, and anomalies without forbidden colors or words", async () => {
    vi.stubGlobal("fetch", makeFixtureFetch());

    const element = await BunsekiDashboardPage();
    const html = renderToStaticMarkup(element);

    expect(html).toContain('id="calendar"');
    expect(html).toContain('id="weather"');
    expect(html).toContain('id="market"');
    expect(html).toContain('id="anomaly"');

    const svgMatches = html.match(/<svg\b/g) ?? [];
    expect(svgMatches.length).toBeGreaterThanOrEqual(7);

    const cftcParsed = parseCftcJson(
      JSON.parse(fixtureBuffer("cftc.json").toString("utf8")) as unknown,
    );
    const latestDate =
      cftcParsed["1170E1"][cftcParsed["1170E1"].length - 1].date;
    const expectedCpAnxW = cpAnxW(cftcParsed, latestDate);
    expect(expectedCpAnxW).not.toBeNull();
    const expectedValueText = formatOneDecimal(expectedCpAnxW!.value);

    expect(html).toContain("＋");
    expect(html).toContain("−");
    expect(html).toContain("基準日");
    expect(html).toContain("2026-11-23");
    expect(html).toContain(expectedValueText);
    expect(html).toContain("占い上の目安");
    expect(html).toContain("投資助言ではありません");
    expect(html).toContain("しるべより");
    expect(html).toContain("掲載していない指標");
    expect(html).toContain("VIX 指数");

    // Anomalies & chips & SQ date for 2026-12-05
    expect(html).toContain("年末ラリー（サンタクロース・ラリー）");
    expect(html).toContain("節分天井・彼岸底");
    expect(html).toContain("Sell in May（ハロウィン指標）");
    expect(html).toContain("月末月初");
    expect(html).toContain("SQ週");
    expect(html).toContain("ドル円の月別の癖");
    expect(html).toContain("統計あり");
    expect(html).toContain("解説のみ");
    expect(html).toContain("2026-12-11");

    expect(html).not.toMatch(
      /emerald|rose-|red-\d|green-|theme-good|theme-bad|Cloud Paletteでは|当たる|儲かる|買い時|売り時/,
    );
  });

  it("renders graceful fallback when all fetches fail while still rendering calendar tiles", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("error", { status: 500 })),
    );

    const element = await BunsekiDashboardPage();
    const html = renderToStaticMarkup(element);

    expect(html).toContain("取得できませんでした");
    const svgMatches = html.match(/<svg\b/g) ?? [];
    expect(svgMatches.length).toBe(0);
    expect(html).not.toContain("159.");
    expect(html).not.toContain("79.2");
    // Calendar tiles need no network and still render
    expect(html).toContain("中宮");
    expect(html).toContain("大雪");
  });

  it("contains no 'use client' directive in page or bunseki dashboard components", () => {
    const files = [
      "src/app/bunseki/page.tsx",
      "src/components/bunseki/Sparkline.tsx",
      "src/components/bunseki/MarketTile.tsx",
      "src/components/bunseki/CpAnxWBreakdown.tsx",
      "src/components/bunseki/InfoTile.tsx",
      "src/components/bunseki/CalendarSection.tsx",
      "src/components/bunseki/WeatherSection.tsx",
      "src/components/bunseki/SeasonalBars.tsx",
      "src/components/bunseki/AnomalySection.tsx",
    ];
    for (const relPath of files) {
      const src = fs.readFileSync(path.join(ROOT, relPath), "utf8");
      expect(src, `${relPath} must not contain 'use client'`).not.toContain(
        "use client",
      );
    }
  });
});
