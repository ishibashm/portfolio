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

function buildSyntheticH15HistoryCsv(): string {
  const header = [
    '"Series Description","Market yield on U.S. Treasury securities at 10-year constant maturity, quoted on investment basis"',
    '"Unit:","Percent:_Per_Year"',
    '"Multiplier:","1"',
    '"Currency:","NA"',
    '"Unique Identifier: ","H15/H15/RIFLGFCY10_N.B"',
    '"Time Period","RIFLGFCY10_N.B"',
  ];
  const rows: string[] = [...header];
  const start = Date.UTC(2022, 0, 3);
  for (let i = 0; i < 1200; i++) {
    const dt = new Date(start + i * 24 * 60 * 60 * 1000);
    const dow = dt.getUTCDay();
    if (dow === 0 || dow === 6) continue;
    const y = dt.getUTCFullYear();
    const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
    const d = String(dt.getUTCDate()).padStart(2, "0");
    const val = (3.8 + 0.4 * Math.sin(i / 25)).toFixed(2);
    rows.push(`${y}-${m}-${d},${val}`);
  }
  return rows.join("\n");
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
  const h15History = buildSyntheticH15HistoryCsv();
  const mofAll = fixtureBuffer("mof-jgbcm.csv");
  const mofCur = fixtureBuffer("mof-jgbcm-current.csv");
  const cftc = fixtureBuffer("cftc.json");
  const etrn = fixtureBuffer("jma-etrn-nagoya-2026-11.html");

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
    if (url.includes("data.jma.go.jp/stats/etrn")) {
      return new Response(new Uint8Array(etrn), {
        status: 200,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }
    if (url.includes("federalreserve.gov")) {
      if (url.includes("rel=H10") && url.includes("lastobs=&from=")) {
        return new Response(new Uint8Array(h10History), { status: 200 });
      }
      if (url.includes("rel=H10")) {
        return new Response(new Uint8Array(h10), { status: 200 });
      }
      if (url.includes("rel=H15") && url.includes("lastobs=&from=")) {
        return new Response(h15History, { status: 200 });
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
  it("renders timeline SVG, range links, series toggles, correlation matrix, event tables, and detail sections without forbidden colors or words", async () => {
    vi.stubGlobal("fetch", makeFixtureFetch());

    const element = await BunsekiDashboardPage({
      searchParams: Promise.resolve({}),
    });
    const html = renderToStaticMarkup(element);

    // Main sections
    expect(html).toContain('id="timeline"');
    expect(html).toContain('id="correlation"');
    expect(html).toContain('id="events"');
    expect(html).toContain('id="details"');
    expect(html).toContain('id="calendar"');
    expect(html).toContain('id="weather"');
    expect(html).toContain('id="market"');
    expect(html).toContain('id="anomaly"');

    // Timeline SVG & controls (3 range links + series toggles)
    expect(html).toContain("同じ時間軸で重ねて見る");
    expect(html).toContain("range=3m");
    expect(html).toContain("range=1y");
    expect(html).toContain("range=5y");
    expect(html).toContain("リンクで系列を足し引きできます");
    expect(html).toContain("zスコア重ね描き");

    const svgMatches = html.match(/<svg\b/g) ?? [];
    expect(svgMatches.length).toBeGreaterThanOrEqual(8);

    // Correlation matrix cells with r and n
    expect(html).toContain("変化どうしの相関");
    expect(html).toMatch(/n=\d+/);
    expect(html).toContain("相関は因果ではありません");

    // Event comparison tables & multiple-testing disclaimer
    expect(html).toContain("イベントの日とそれ以外の日");
    expect(html).toContain("Bonferroni");
    expect(html).toContain("同時に");
    expect(html).toContain("暦（一粒万倍日・天赦日・大安）は占い上の目安");

    // Existing detail tiles assertions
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
    expect(html).toContain(expectedValueText);
    expect(html).toContain("占い上の目安");
    expect(html).toContain("投資助言ではありません");
    expect(html).toContain("しるべより");
    expect(html).toContain("掲載していない指標");
    expect(html).toContain("過去の気象データ検索");

    // Forbidden colors / words
    expect(html).not.toMatch(
      /emerald|rose-|red-\d|green-|theme-good|theme-bad|Cloud Paletteでは|当たる|儲かる|買い時|売り時/,
    );
  });

  it("renders graceful fallback when all fetches fail while still rendering calendar tiles", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("error", { status: 500 })),
    );

    const element = await BunsekiDashboardPage({
      searchParams: Promise.resolve({}),
    });
    const html = renderToStaticMarkup(element);

    expect(html).toContain("取得できませんでした");
    expect(html).not.toContain("159.");
    expect(html).not.toContain("79.2");
    // Calendar tiles need no network and still render
    expect(html).toContain("中宮");
    expect(html).toContain("大雪");
  });

  it("reflects ?range=3m&s=usdjpy,temp in range selection and series toggles", async () => {
    vi.stubGlobal("fetch", makeFixtureFetch());

    const element = await BunsekiDashboardPage({
      searchParams: Promise.resolve({ range: "3m", s: "usdjpy,temp" }),
    });
    const html = renderToStaticMarkup(element);

    expect(html).toContain('aria-current="page"');
    expect(html).toContain(
      'href="/bunseki?range=3m&amp;s=usdjpy,temp#timeline"',
    );
    expect(html).toContain("対象期間：3か月");
    expect(html).toContain("選択系列：ドル円・名古屋の平均気温");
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
      "src/components/bunseki/TodayStrip.tsx",
      "src/components/bunseki/TimelineControls.tsx",
      "src/components/bunseki/TimelineChart.tsx",
      "src/components/bunseki/CorrelationMatrix.tsx",
      "src/components/bunseki/EventComparisonTables.tsx",
    ];
    for (const relPath of files) {
      const src = fs.readFileSync(path.join(ROOT, relPath), "utf8");
      expect(src, `${relPath} must not contain 'use client'`).not.toContain(
        "use client",
      );
    }
  });
});
