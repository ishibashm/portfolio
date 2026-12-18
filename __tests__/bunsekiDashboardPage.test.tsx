import fs from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import BunsekiDashboardPage, { metadata } from "@/app/bunseki/page";
import {
  CANDLE_CLOSE_CAPTION,
  CHANGEPOINT_LEGEND_CAPTION,
  FAN_BAND_CAPTION,
  fracToPercent,
  FUTURE_ZOOM_NOTE,
  INDICATOR_LEGEND_CAPTION,
  MONTHLY_BAND_CAPTION,
  WEATHER_BAND_CAPTION,
} from "@/components/bunseki/HeroTimeline";
import { STL_METHOD_LINE } from "@/components/bunseki/StlSection";
import { ThermometerGauge } from "@/components/bunseki/ThermometerGauge";
import {
  THERMO_METHOD_LINE,
  ThermometerSection,
} from "@/components/bunseki/ThermometerSection";
import { __resetAdvancedMemoForTests } from "@/lib/bunseki/advanced";
import { WATCHER_SA_XLSX_URL } from "@/lib/bunseki/cabinetWatcher";
import {
  BACKTEST_SECTION_HEADING,
  CHART_READING_METHOD_LINE,
} from "@/lib/bunseki/chart";
import { cpAnxW, formatOneDecimal } from "@/lib/bunseki/cpAnxW";
import { CPI_2020_BASE_URL, CPI_2025_BASE_URL } from "@/lib/bunseki/cpiItems";
import { buildAxis, EVENT_AVG_LABEL, HERO_NOTE } from "@/lib/bunseki/hero";
import {
  __resetHourlyCacheForTests,
  JIKIBAN_COMMON_ONLY_NOTE,
  JIKIBAN_NOTE,
  JIKIBAN_TONE_HEX,
  JMA_AMEDAS_LATEST_TIME_URL,
  JMA_HOURLY_FAIL_REASON,
  JMA_HOURLY_SOURCE,
} from "@/lib/bunseki/hourly";
import { parseCftcJson } from "@/lib/bunseki/marketParsers";
import { __resetMarketCacheForTests } from "@/lib/bunseki/marketSources";
import { MLIT_HOUSING_PAGE_URL } from "@/lib/bunseki/mlitHousing";
import {
  THERMO_NOTE,
  thermoColor,
  type ThermometerResult,
} from "@/lib/bunseki/thermo";
import { buildTodayBoard } from "@/lib/todayDirections";
import { __resetFetchJsonCacheForTest } from "@/lib/todayWeather/fetchJson";

const mockGetRegisteredProfile = vi.fn(
  async (): Promise<{
    origin: { lat: number; lon: number; name: string; slug: string } | null;
    birthDate?: string;
  } | null> => null,
);

vi.mock("@/lib/todayWeather/registeredOrigin", () => ({
  getRegisteredProfile: () => mockGetRegisteredProfile(),
}));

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
  for (let i = 0; i < 1800; i++) {
    const dt = new Date(start + i * 24 * 60 * 60 * 1000);
    if (dt.getTime() > Date.UTC(2026, 11, 4)) break;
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

function buildSyntheticWtiCsv(): string {
  const rows = ["observation_date,DCOILWTICO"];
  const start = Date.UTC(2021, 0, 4);
  for (let i = 0; i < 2160; i++) {
    const dt = new Date(start + i * 24 * 60 * 60 * 1000);
    if (dt.getTime() > Date.UTC(2026, 11, 4)) break;
    const dow = dt.getUTCDay();
    if (dow === 0 || dow === 6) continue;
    const y = dt.getUTCFullYear();
    const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
    const d = String(dt.getUTCDate()).padStart(2, "0");
    const val = (72.5 + 8.0 * Math.cos(i / 40)).toFixed(2);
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

function makePrefForecastFixture(opts: {
  areaCode: string;
  areaName: string;
  amedasCode: string;
  weather: string;
  pop: string;
  max: string;
  min: string;
}) {
  return [
    {
      publishingOffice: "気象庁",
      reportDatetime: "2026-12-05T05:00:00+09:00",
      timeSeries: [
        {
          timeDefines: [
            "2026-12-05T05:00:00+09:00",
            "2026-12-06T00:00:00+09:00",
          ],
          areas: [
            {
              area: { name: opts.areaName, code: opts.areaCode },
              weathers: [opts.weather, "くもり"],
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
              area: { name: opts.areaName, code: opts.areaCode },
              pops: ["10", opts.pop, "10"],
            },
          ],
        },
        {
          timeDefines: [
            "2026-12-05T09:00:00+09:00",
            "2026-12-06T00:00:00+09:00",
            "2026-12-06T09:00:00+09:00",
          ],
          areas: [
            {
              area: { name: opts.areaName, code: opts.amedasCode },
              temps: [opts.max, opts.min, opts.max],
            },
          ],
        },
      ],
    },
  ];
}

const PREF_FORECAST_FIXTURES: Record<string, unknown> = {
  "130000": makePrefForecastFixture({
    areaCode: "130010",
    areaName: "東京地方",
    amedasCode: "44132",
    weather: "晴れ　時々　くもり",
    pop: "20",
    max: "14",
    min: "6",
  }),
  "230000": makePrefForecastFixture({
    areaCode: "230010",
    areaName: "愛知県西部",
    amedasCode: "51106",
    weather: "晴れ",
    pop: "10",
    max: "15",
    min: "5",
  }),
  "270000": makePrefForecastFixture({
    areaCode: "270000",
    areaName: "大阪府",
    amedasCode: "62078",
    weather: "くもり",
    pop: "30",
    max: "16",
    min: "7",
  }),
  "320000": makePrefForecastFixture({
    areaCode: "320010",
    areaName: "東部",
    amedasCode: "68132",
    weather: "雨",
    pop: "70",
    max: "11",
    min: "4",
  }),
};

function buildShortRecentH10HistoryCsv(fullCsv: Buffer): string {
  // Keep 2005..2021 (>2000 obs so fetchUsdJpyHistory passes minObs=2000),
  // and keep only the latest 3 months in 2026 so 5y event sample is < 20.
  const lines = fullCsv.toString("utf8").split(/\r?\n/);
  return lines
    .filter((line, idx) => {
      if (idx < 6) return true;
      const m = /^"?(\d{4}-\d{2}-\d{2})"?/.exec(line);
      if (!m) return false;
      const date = m[1];
      return date < "2021-12-01" || date >= "2026-09-01";
    })
    .join("\n");
}

function makeAmedasBlockFixture(blockHour: number): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (let offset = 0; offset < 3; offset++) {
    const h = blockHour + offset;
    if (h > 23) break;
    const hh = String(h).padStart(2, "0");
    out[`20261205${hh}0000`] = {
      temp: [Number((6.2 + h * 0.6).toFixed(1)), 0],
      precipitation1h: [h === 6 ? 0.5 : 0, 0],
    };
  }
  return out;
}

function makeFixtureFetch(opts?: {
  failDecisionSources?: boolean;
  failLandPricePrefs?: readonly string[];
  shortUsdJpyHistory?: boolean;
  failHourly?: boolean;
}) {
  const h10 = fixtureBuffer("fed-h10.csv");
  const fullH10History = fixtureBuffer("fed-h10-history-jpy.csv");
  const h10History = opts?.shortUsdJpyHistory
    ? Buffer.from(buildShortRecentH10HistoryCsv(fullH10History), "utf8")
    : fullH10History;
  const h15 = fixtureBuffer("fed-h15.csv");
  const h15History = buildSyntheticH15HistoryCsv();
  const wtiCsv = buildSyntheticWtiCsv();
  const mofAll = fixtureBuffer("mof-jgbcm.csv");
  const mofCur = fixtureBuffer("mof-jgbcm-current.csv");
  const cftc = fixtureBuffer("cftc.json");
  const etrn = fixtureBuffer("jma-etrn-nagoya-2026-11.html");
  const mlitHtml = fixtureBuffer("mlit-housing-page.html");
  const mlitXlsx = fixtureBuffer("mlit-housing-sample.xlsx");
  const land25 = fixtureBuffer("land-price-aichi-2025.zip");
  const land26 = fixtureBuffer("land-price-aichi-2026.zip");
  const watcherXlsx = fixtureBuffer("cabinet-watcher-sa-sample.xlsx");
  const cpi20 = fixtureBuffer("cpi-2020-sample.csv");
  const cpi25 = fixtureBuffer("cpi-2025-sample.csv");

  return vi.fn(async (input: string | URL | Request) => {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : input.url;

    if (url === JMA_AMEDAS_LATEST_TIME_URL) {
      if (opts?.failHourly) {
        return new Response("error", { status: 503 });
      }
      return new Response("2026-12-05T10:00:00+09:00\n", { status: 200 });
    }
    const amedasPointMatch =
      /jma\.go\.jp\/bosai\/amedas\/data\/point\/\d{5}\/20261205_(\d{2})\.json/.exec(
        url,
      );
    if (amedasPointMatch) {
      if (opts?.failHourly) {
        return new Response("error", { status: 503 });
      }
      return new Response(
        JSON.stringify(makeAmedasBlockFixture(Number(amedasPointMatch[1]))),
        {
          status: 200,
          headers: { "content-type": "application/json" },
        },
      );
    }
    if (url.includes("jma.go.jp/bosai/forecast/data/forecast/010000.json")) {
      return new Response(JSON.stringify(JMA_NATIONAL_FIXTURE), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    const prefForecastMatch =
      /jma\.go\.jp\/bosai\/forecast\/data\/forecast\/(\d{6})\.json/.exec(url);
    if (prefForecastMatch && PREF_FORECAST_FIXTURES[prefForecastMatch[1]]) {
      return new Response(
        JSON.stringify(PREF_FORECAST_FIXTURES[prefForecastMatch[1]]),
        {
          status: 200,
          headers: { "content-type": "application/json" },
        },
      );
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
    if (url.includes("fred.stlouisfed.org/graph/fredgraph.csv")) {
      return new Response(wtiCsv, { status: 200 });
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

    if (!opts?.failDecisionSources) {
      if (url === MLIT_HOUSING_PAGE_URL) {
        return new Response(new Uint8Array(mlitHtml), { status: 200 });
      }
      if (url.endsWith("/001473668.xlsx")) {
        return new Response(new Uint8Array(mlitXlsx), { status: 200 });
      }
      const landMatch = /L02-(26|25)_(\d{2})_GML\.zip/.exec(url);
      if (landMatch) {
        const [, yy, prefStr] = landMatch;
        if (opts?.failLandPricePrefs?.includes(prefStr)) {
          return new Response("not found", { status: 404 });
        }
        return new Response(new Uint8Array(yy === "26" ? land26 : land25), {
          status: 200,
        });
      }
      if (url === WATCHER_SA_XLSX_URL) {
        return new Response(new Uint8Array(watcherXlsx), { status: 200 });
      }
      if (url === CPI_2020_BASE_URL) {
        return new Response(new Uint8Array(cpi20), { status: 200 });
      }
      if (url === CPI_2025_BASE_URL) {
        return new Response(new Uint8Array(cpi25), { status: 200 });
      }
    }

    return new Response("not found", { status: 404 });
  });
}

function extractSummaryCardHtml(html: string): string {
  const m = /<section id="summary"[\s\S]*?<\/section>/.exec(html);
  expect(m).not.toBeNull();
  return m![0];
}

function extractHeroRowBlocks(summaryHtml: string): Map<string, string> {
  const map = new Map<string, string>();
  const re = /<div data-hero-row="([^"]+)"/g;
  const starts: { id: string; index: number }[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(summaryHtml)) !== null) {
    starts.push({ id: m[1], index: m.index });
  }
  const hourlyStart = summaryHtml.indexOf('data-hourly-band="true"');
  const legendStart = summaryHtml.indexOf('data-hero-legend="true"');
  const candidates = [hourlyStart, legendStart].filter((i) => i >= 0);
  const limit =
    candidates.length > 0 ? Math.min(...candidates) : summaryHtml.length;
  for (let i = 0; i < starts.length; i++) {
    const end = i + 1 < starts.length ? starts[i + 1].index : limit;
    map.set(starts[i].id, summaryHtml.slice(starts[i].index, end));
  }
  return map;
}

function extractHourlyBandBlock(summaryHtml: string): string {
  const start = summaryHtml.indexOf('data-hourly-band="true"');
  expect(start).toBeGreaterThanOrEqual(0);
  const legendStart = summaryHtml.indexOf('data-hero-legend="true"', start);
  const noteStart = summaryHtml.indexOf('data-hero-note="true"', start);
  const candidates = [legendStart, noteStart].filter((i) => i >= 0);
  const end =
    candidates.length > 0 ? Math.min(...candidates) : summaryHtml.length;
  return summaryHtml.slice(start, end);
}

beforeEach(() => {
  __resetMarketCacheForTests();
  __resetFetchJsonCacheForTest();
  __resetHourlyCacheForTests();
  __resetAdvancedMemoForTests();
  mockGetRegisteredProfile.mockReset();
  mockGetRegisteredProfile.mockResolvedValue(null);
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-05T10:00:00+09:00"));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("BunsekiDashboardPage", () => {
  it("renders common-axis hero timeline in summary card with 3m default, aligned dates, 17 closed details including #chart-reading/#thermometer/#stl, single HERO_NOTE, and no forbidden words or statistical numbers", async () => {
    vi.stubGlobal("fetch", makeFixtureFetch());

    const element = await BunsekiDashboardPage({
      searchParams: Promise.resolve({}),
    });
    const html = renderToStaticMarkup(element);
    const summaryHtml = extractSummaryCardHtml(html);

    // (a) Common-axis hero rows, display order & consolidated IDs (8 rows)
    expect(summaryHtml).toContain("いまの要点");
    const rowIds = Array.from(
      summaryHtml.matchAll(/data-hero-row="([^"]+)"/g),
      (m) => m[1],
    );
    expect(rowIds).toEqual([
      "weather",
      "usdjpy",
      "koyomi-events",
      "rates",
      "cot-jpy",
      "watcher",
      "cpi",
      "housing",
    ]);
    for (const legacyId of ["koyomi", "events", "astro", "us10y", "jp10y"]) {
      expect(summaryHtml).not.toContain(`data-hero-row="${legacyId}"`);
    }

    const rowBlocks = extractHeroRowBlocks(summaryHtml);

    // Every row has 1 SVG sharing horizontal viewBox="0 0 1000 ..."
    for (const [id, block] of rowBlocks.entries()) {
      const svgs = block.match(/<svg\b[^>]*>/g) ?? [];
      expect(svgs, `row ${id} svg count`).toHaveLength(1);
      expect(svgs[0]).toMatch(/viewBox="0 0 1000 \d+"/);
      expect(svgs[0]).toContain('preserveAspectRatio="none"');
    }

    // Axis header labels and default range=3m (today fixed at 72.00%, no zoom note on 3m)
    expect(summaryHtml).toContain(">過去<");
    expect(summaryHtml).toContain(">今日 12/5<");
    expect(summaryHtml).toContain(">これから<");
    expect(summaryHtml).not.toContain(FUTURE_ZOOM_NOTE);
    expect(summaryHtml).not.toMatch(/<a[^>]+href="\/bunseki\?/);
    expect(summaryHtml).toMatch(
      /aria-current="page"[^>]*data-bunseki-href="\/bunseki"/,
    );
    expect(html).toContain("対象期間：3か月");

    // HourlyBand appears exactly once directly after all 8 hero rows and before legend & HERO_NOTE
    expect(summaryHtml.match(/data-hourly-band="true"/g) ?? []).toHaveLength(1);
    expect(html.match(/data-hourly-band="true"/g) ?? []).toHaveLength(1);
    const housingIdx = summaryHtml.indexOf('data-hero-row="housing"');
    const hourlyIdx = summaryHtml.indexOf('data-hourly-band="true"');
    const legendIdx = summaryHtml.indexOf('data-hero-legend="true"');
    const noteIdx = summaryHtml.indexOf('data-hero-note="true"');
    expect(housingIdx).toBeGreaterThan(-1);
    expect(hourlyIdx).toBeGreaterThan(housingIdx);
    expect(legendIdx).toBeGreaterThan(hourlyIdx);
    expect(noteIdx).toBeGreaterThan(legendIdx);

    const hourlyBlock = extractHourlyBandBlock(summaryHtml);
    expect(hourlyBlock).toContain("今日の時間");
    expect(hourlyBlock).toContain("東京");
    expect(hourlyBlock).toContain(JIKIBAN_NOTE);
    expect(hourlyBlock).toContain(JIKIBAN_COMMON_ONLY_NOTE);
    expect(hourlyBlock).toContain(JMA_HOURLY_SOURCE.shortLabel);
    expect(hourlyBlock).not.toContain(JIKIBAN_TONE_HEX.good);
    expect(hourlyBlock).toContain(JIKIBAN_TONE_HEX.bad);
    for (const word of [
      "買い",
      "売り",
      "チャンス",
      "予測",
      "見込み",
      "でしょう",
      "目標",
      "おすすめ",
    ]) {
      expect(
        hourlyBlock,
        `hourly band must not contain "${word}"`,
      ).not.toContain(word);
    }

    // Unified legend appears once; captions are not repeated under individual rows
    expect(summaryHtml.match(/data-hero-legend="true"/g) ?? []).toHaveLength(1);
    expect(summaryHtml.split(FAN_BAND_CAPTION).length - 1).toBe(1);
    expect(summaryHtml.split(EVENT_AVG_LABEL).length - 1).toBe(1);
    expect(summaryHtml.split(WEATHER_BAND_CAPTION).length - 1).toBe(1);
    expect(summaryHtml.split(MONTHLY_BAND_CAPTION).length - 1).toBe(1);
    expect(summaryHtml.split(INDICATOR_LEGEND_CAPTION).length - 1).toBe(1);
    expect(summaryHtml.split(CHANGEPOINT_LEGEND_CAPTION).length - 1).toBe(1);

    // ThermometerGauge in summary card (shows word + percentile + 2 contributors + SVG liquid + 3 zones + marker)
    expect(summaryHtml).toContain('data-thermo-gauge="true"');
    expect(summaryHtml).toContain('data-thermo-state="ok"');
    expect(summaryHtml).toContain('data-thermo-liquid="true"');
    expect(summaryHtml).toContain('data-thermo-marker="true"');
    expect(summaryHtml).toContain('data-thermo-zone="cold"');
    expect(summaryHtml).toContain("全体の温度：");
    expect(summaryHtml).toMatch(/分位\s*\d+%/);
    expect(summaryHtml).toContain('data-thermo-contributors="true"');
    expect(summaryHtml).toContain("物価が低め・ドル円が高め");

    // STL overlay is OFF by default; toggle link is present
    expect(summaryHtml).not.toContain('data-hero-line="stl-trend"');
    expect(summaryHtml).toContain('data-hero-stl-toggle="true"');
    expect(summaryHtml).toContain("傾向線 入");

    // Change points per row are <= 3 and strictly within displayed 3m window
    const axisForCp = buildAxis({ todayJst: "2026-12-05", range: "3m" });
    for (const [id, block] of rowBlocks.entries()) {
      const cpMatches = Array.from(
        block.matchAll(/data-hero-changepoint="true" data-date="([^"]+)"/g),
        (m) => m[1],
      );
      expect(
        cpMatches.length,
        `row ${id} <= 3 changepoints`,
      ).toBeLessThanOrEqual(3);
      for (const dt of cpMatches) {
        expect(
          dt >= axisForCp.from && dt <= axisForCp.today,
          `row ${id} cp ${dt} in window`,
        ).toBe(true);
      }
    }
    for (const [id, block] of rowBlocks.entries()) {
      expect(block, `row ${id} no repeated fan caption`).not.toContain(
        FAN_BAND_CAPTION,
      );
      expect(block, `row ${id} no repeated weather caption`).not.toContain(
        WEATHER_BAND_CAPTION,
      );
      expect(block, `row ${id} no repeated monthly caption`).not.toContain(
        MONTHLY_BAND_CAPTION,
      );
    }

    expect(rowBlocks.get("weather")).toContain('data-hero-band="climatology"');
    expect(rowBlocks.get("cpi")).toContain('data-hero-band="monthly-season"');
    expect(rowBlocks.get("koyomi-events")).toContain(
      "→ 確定申告 2/16（あと73日）",
    );
    expect(rowBlocks.get("koyomi-events")).toMatch(
      /次：引越し \d+\/\d+（あと\d+日）/,
    );
    // Rates row has both US and JP daily candles (日足) and right-hand values
    expect(rowBlocks.get("rates")).toContain(
      'data-hero-candles="true" data-hero-series="us10y"',
    );
    expect(rowBlocks.get("rates")).toContain(
      'data-hero-candles="true" data-hero-series="jp10y"',
    );
    expect(rowBlocks.get("rates")).toMatch(/米 \d+\.\d+%/);
    expect(rowBlocks.get("rates")).toMatch(/日 \d+\.\d+%/);

    // Indicator overlays on market rows: BB band, MA short/long, key level line, <= 1 shortWord per row/sub-series
    expect(rowBlocks.get("usdjpy")).toContain('data-hero-band="bollinger"');
    expect(rowBlocks.get("usdjpy")).toContain('data-hero-line="ma-short"');
    expect(rowBlocks.get("usdjpy")).toContain('data-hero-line="ma-long"');
    expect(rowBlocks.get("usdjpy")).toContain('data-hero-level="true"');
    expect(rowBlocks.get("rates")).toContain(
      'data-hero-band="bollinger" data-hero-series="us10y"',
    );
    expect(rowBlocks.get("rates")).toContain(
      'data-hero-line="ma-short" data-hero-series="us10y"',
    );
    expect(rowBlocks.get("rates")).toContain(
      'data-hero-line="ma-long" data-hero-series="jp10y"',
    );
    expect(rowBlocks.get("cot-jpy")).toContain('data-hero-band="bollinger"');
    expect(rowBlocks.get("cot-jpy")).toContain('data-hero-line="ma-short"');
    for (const [id, block] of rowBlocks.entries()) {
      if (id === "rates") {
        for (const subId of ["us10y", "jp10y"]) {
          const words =
            block.match(
              new RegExp(
                `data-hero-indicator-word="true" data-hero-series="${subId}"`,
                "g",
              ),
            ) ?? [];
          expect(
            words.length,
            `rates/${subId} <= 1 shortWord`,
          ).toBeLessThanOrEqual(1);
        }
      } else {
        const words = block.match(/data-hero-indicator-word="true"/g) ?? [];
        expect(words.length, `row ${id} <= 1 shortWord`).toBeLessThanOrEqual(1);
      }
    }
    for (const noOverlayId of ["cpi", "housing"]) {
      expect(rowBlocks.get(noOverlayId)).not.toContain(
        'data-hero-band="bollinger"',
      );
      expect(rowBlocks.get(noOverlayId)).not.toContain(
        'data-hero-line="ma-short"',
      );
      expect(rowBlocks.get(noOverlayId)).not.toContain(
        'data-hero-level="true"',
      );
    }

    // Position alignment: left% matches buildAxis("3m").dateToFrac (today = 72.00%) across rows
    const axis3m = buildAxis({ todayJst: "2026-12-05", range: "3m" });
    const todayPct = fracToPercent(axis3m.dateToFrac("2026-12-05"));
    expect(todayPct).toBe("72.00%");
    expect(summaryHtml).toContain(
      `data-hero-today-label="true" data-date="2026-12-05"`,
    );
    expect(summaryHtml).toContain(`left:${todayPct}`);

    // USDJPY event flag and koyomi-events setsuiri mark on 2026-12-07 share exact left%
    const sharedDate = "2026-12-07";
    const sharedPct = fracToPercent(axis3m.dateToFrac(sharedDate));
    expect(rowBlocks.get("usdjpy")).toMatch(
      new RegExp(
        `data-hero-flag="event" data-date="${sharedDate}"[^>]*style="[^"]*left:${sharedPct}`,
      ),
    );
    expect(rowBlocks.get("koyomi-events")).toMatch(
      new RegExp(
        `data-hero-mark="setsuiri" data-date="${sharedDate}"[^>]*style="[^"]*left:${sharedPct}`,
      ),
    );

    // HERO_NOTE appears exactly once in #summary; old correlation/upcoming blocks are removed
    expect(summaryHtml.split(HERO_NOTE).length - 1).toBe(1);
    expect(summaryHtml).not.toContain("いま目立つ関係");
    expect(summaryHtml).not.toContain("次に来るイベント");

    // Below timeline: 方位の今日 (no duplicate weather spotlight), 次に決める時期 (<=5 lines), region form
    expect(summaryHtml).toContain("方位の今日");
    expect(summaryHtml).toContain("次に決める時期");
    expect(summaryHtml).toContain("地域：東京都（既定）");
    expect(summaryHtml).toContain('name="pref"');
    expect(summaryHtml).not.toContain('name="range"');
    expect(summaryHtml).not.toContain('name="s"');

    // Weather is in the weather row, not duplicated in a separate weather spotlight
    expect(rowBlocks.get("weather")).toContain("東京の気温");
    expect(rowBlocks.get("weather")).toContain("晴れ時々くもり");
    expect(summaryHtml).not.toContain("東京は晴れ時々くもり");

    const board = buildTodayBoard(new Date("2026-12-05T10:00:00+09:00"));
    const expectedDirection =
      board.common.length > 0
        ? `避けたい方位は${board.common.map((c) => `${c.label}（${c.reason}）`).join("・")}。吉方位は本命星で異なる（登録すると表示）`
        : "全員に共通の避けたい方位はない。吉方位は本命星で異なる（登録すると表示）";
    expect(summaryHtml).toContain(expectedDirection);
    expect(summaryHtml).toContain('href="/profile"');

    const decisionSectionMatch = /次に決める時期[\s\S]*?地域：/.exec(
      summaryHtml,
    );
    expect(decisionSectionMatch).not.toBeNull();
    const decisionLis = decisionSectionMatch![0].match(/<li\b/g) ?? [];
    expect(decisionLis.length).toBeGreaterThan(0);
    expect(decisionLis.length).toBeLessThanOrEqual(5);

    // (b) 17 top-level details, all closed by default (including #chart-reading, #thermometer, #stl)
    const topDetailsIds = [
      "weather",
      "calendar",
      "timeline",
      "chart-reading",
      "thermometer",
      "stl",
      "move",
      "asset",
      "estate",
      "economy",
      "deadline",
      "unused",
      "correlation",
      "events",
      "details",
      "license",
      "method",
    ];
    for (const id of topDetailsIds) {
      expect(html).toContain(`<details id="${id}"`);
    }
    const topDetailsMatches = html.match(/<details id="[^"]+"/g) ?? [];
    expect(topDetailsMatches).toHaveLength(17);

    const openDetailsMatches =
      html.match(/<details\b[^>]*\bopen(?:\s|>|=)/g) ?? [];
    expect(openDetailsMatches).toHaveLength(0);

    // #thermometer details: closed, loadings table, score history SVG, method, note, no forbidden words or green/red
    const thermoMatch = /<details id="thermometer"[\s\S]*?<\/details>/.exec(
      html,
    );
    expect(thermoMatch).not.toBeNull();
    const thermoHtml = thermoMatch![0];
    expect(thermoHtml).toContain("全体の温度計（構成）");
    expect(thermoHtml).toContain('data-thermo-history-svg="true"');
    expect(thermoHtml).toContain('data-thermo-history-line="true"');
    expect(thermoHtml).toContain('data-thermo-latest-dot="true"');
    expect(thermoHtml).toContain('data-thermo-latest-label="true"');
    expect(thermoHtml).toContain('data-thermo-pending="true"');
    expect(thermoHtml).toContain("発表待ちのため、温度計はまだ計算できません");
    expect(thermoHtml).toContain('data-thermo-loadings-table="true"');
    expect(thermoHtml).toContain("説明される分散の割合");
    expect(thermoHtml).toContain("除いた系列");
    expect(thermoHtml).toContain(THERMO_METHOD_LINE);
    expect(thermoHtml).toContain(THERMO_NOTE);
    expect(thermoHtml).not.toMatch(
      /emerald|rose-|red-\d|green-|theme-good|theme-bad|#15803d|#b91c1c/,
    );
    const thermoPlain = thermoHtml.replace(/<[^>]+>/g, " ");
    for (const word of [
      "買い",
      "売り",
      "チャンス",
      "予測",
      "見込み",
      "でしょう",
      "目標",
      "おすすめ",
    ]) {
      expect(
        thermoPlain,
        `#thermometer must not contain "${word}"`,
      ).not.toContain(word);
    }

    // #stl details: closed, 3 monthly series, sparklines, 12-month bars, method, no forbidden words or green/red
    const stlMatch = /<details id="stl"[\s\S]*?<\/details>/.exec(html);
    expect(stlMatch).not.toBeNull();
    const stlHtml = stlMatch![0];
    expect(stlHtml).toContain("季節と傾向（STL）");
    expect(stlHtml).toContain('data-stl-series="watcher"');
    expect(stlHtml).toContain('data-stl-series="cpi"');
    expect(stlHtml).toContain('data-stl-series="housing"');
    expect(stlHtml).toContain('data-stl-sparkline="true"');
    expect(stlHtml).toContain('data-stl-seasonal-bars="true"');
    expect(stlHtml).toContain(STL_METHOD_LINE);
    expect(stlHtml).not.toMatch(
      /emerald|rose-|red-\d|green-|theme-good|theme-bad|#15803d|#b91c1c/,
    );
    const stlPlain = stlHtml.replace(/<[^>]+>/g, " ");
    for (const word of [
      "買い",
      "売り",
      "チャンス",
      "予測",
      "見込み",
      "でしょう",
      "目標",
      "おすすめ",
    ]) {
      expect(stlPlain, `#stl must not contain "${word}"`).not.toContain(word);
    }

    // #chart-reading details: single, closed, placed right after #timeline, headings, n<20 「例が少ない」 without numbers, no forbidden words, no green/red
    expect(html.match(/<details id="chart-reading"/g) ?? []).toHaveLength(1);
    const timelinePos = html.indexOf('<details id="timeline"');
    const chartReadingPos = html.indexOf('<details id="chart-reading"');
    const movePos = html.indexOf('<details id="move"');
    expect(chartReadingPos).toBeGreaterThan(timelinePos);
    expect(chartReadingPos).toBeLessThan(movePos);

    const chartReadingMatch =
      /<details id="chart-reading"[\s\S]*?<\/details>/.exec(html);
    expect(chartReadingMatch).not.toBeNull();
    const chartReadingHtml = chartReadingMatch![0];
    expect(chartReadingHtml).toContain("チャートの読み方（足と手法）");
    expect(chartReadingHtml).toContain("1. 足について");
    expect(chartReadingHtml).toContain("2. 系列ごとの手法の表");
    expect(chartReadingHtml).toContain("3. 複数の足の一致");
    expect(chartReadingHtml).toContain("4. 答え合わせ");
    expect(chartReadingHtml).toContain("6. 流れが変わった時期");
    expect(chartReadingHtml).toContain("7. 扇形の比較");
    expect(chartReadingHtml).toContain(
      'data-chart-reading-table="changepoints"',
    );
    expect(chartReadingHtml).toContain(
      'data-chart-reading-table="fan-comparison"',
    );
    expect(chartReadingHtml).toContain('data-reading-fan-series="usdjpy"');
    expect(chartReadingHtml).toContain('data-fan-winner-label="true"');
    // Out-of-window 5y changepoints appear in detail table (e.g. usdjpy 2022-04-22)
    expect(chartReadingHtml).toContain('data-reading-cp-date="2022-04-22"');
    expect(chartReadingHtml).toContain(BACKTEST_SECTION_HEADING);
    expect(chartReadingHtml).toContain("過去の割合（n件）");
    expect(chartReadingHtml).toContain(CHART_READING_METHOD_LINE);
    expect(chartReadingHtml).toContain("上昇 ");
    expect(chartReadingHtml).toContain("例が少ない");
    const insuffCells = Array.from(
      chartReadingHtml.matchAll(
        /<td[^>]*data-backtest-insufficient="true"[^>]*>([^<]*)<\/td>/g,
      ),
      (m) => m[1],
    );
    expect(insuffCells.length).toBeGreaterThan(0);
    for (const text of insuffCells) {
      expect(text).toBe("例が少ない");
      expect(text).not.toMatch(/\d/);
    }
    const chartReadingPlain = chartReadingHtml.replace(/<[^>]+>/g, " ");
    for (const word of [
      "買い",
      "売り",
      "チャンス",
      "予測",
      "見込み",
      "でしょう",
      "目標",
      "おすすめ",
    ]) {
      expect(
        chartReadingPlain,
        `#chart-reading must not contain "${word}"`,
      ).not.toContain(word);
    }
    expect(chartReadingHtml).not.toMatch(
      /emerald|rose-|red-\d|green-|theme-good|theme-bad|#15803d|#b91c1c/,
    );

    // (c) Forbidden predictive words absent from summary card (excluding required "予測ではありません" negations and "買い物" category label)
    const summaryWithoutNegation = summaryHtml
      .replaceAll("予測ではありません", "")
      .replaceAll("買い物", "");
    const summaryForbidden = [
      "買い",
      "売り",
      "チャンス",
      "予測",
      "見込み",
      "でしょう",
      "目標",
      "買い時",
      "売り時",
      "おすすめ",
    ];
    for (const word of summaryForbidden) {
      expect(
        summaryWithoutNegation,
        `summary card must not contain "${word}"`,
      ).not.toContain(word);
    }

    // No statistical numbers in #summary (r, n=, p=, rank %, YoY %)
    const summaryText = summaryHtml.replace(/<[^>]+>/g, " ");
    expect(summaryText).not.toMatch(
      /\br\s*=|\bn\s*=\s*\d+|\bp\s*[=＜<]|上位\d+%|下位\d+%|前年比[−+]?\d|前年より(?:高い|低い)（\d/,
    );

    // Green and red hex colors appear ONLY in the koyomi-events row
    expect(rowBlocks.get("koyomi-events")).toContain("#15803d");
    for (const [id, block] of rowBlocks.entries()) {
      if (id === "koyomi-events") continue;
      expect(block, `row ${id} must not use green hex`).not.toContain(
        "#15803d",
      );
      expect(block, `row ${id} must not use red hex`).not.toContain("#b91c1c");
      expect(block, `row ${id} must not use red rgba`).not.toContain(
        "185, 28, 28",
      );
    }

    // Disclaimers: 「投資助言ではありません」 appears once across entire page
    expect(summaryHtml.match(/投資助言ではありません/g) ?? []).toHaveLength(1);
    expect(summaryHtml.match(/相関は因果ではありません/g) ?? []).toHaveLength(
      1,
    );
    expect(html.match(/投資助言ではありません/g) ?? []).toHaveLength(1);

    // (e) License verdict table includes all required items & new public agencies
    const licenseSection = /<details id="license"[\s\S]*?<\/details>/.exec(
      html,
    );
    expect(licenseSection).not.toBeNull();
    const licenseHtml = licenseSection![0];
    for (const item of [
      "VIX",
      "日経平均",
      "S&amp;P 500",
      "TOPIX",
      "ダウ",
      "ナスダック",
      "SOX",
      "金",
      "ビットコイン",
      "原油",
      "国土交通省",
      "内閣府",
      "総務省統計局",
      "国土数値情報",
    ]) {
      expect(licenseHtml, `license table must include ${item}`).toContain(item);
    }

    // Timeline SVG, monthly series toggles, astro lanes & notes
    expect(html).toContain("重ねて見る（グラフ）");
    expect(html).not.toContain("range=3m");
    expect(html).toContain("range=1y");
    expect(html).toContain("range=5y");
    expect(html).toContain("原油（WTI）");
    expect(html).toContain("マンション価格指数");
    expect(html).toContain("景気ウォッチャー 南関東DI");
    expect(html).toContain("CPI 自動車");
    expect(html).toContain("zスコア重ね描き");
    expect(html).toContain("天文（計算の事実）");
    expect(html).toContain("水星逆行（天文の事実：見かけの逆行）");
    expect(html).toContain("2025年以降のみ表示");

    // Correlation matrix & Event comparison tables & Astro reference
    expect(html).toContain("相関の表（変化どうし）");
    expect(html).toContain("全13系列");
    expect(html).toContain("イベントの日とそれ以外の日");
    expect(html).toContain("FDR");
    expect(html).toContain("Benjamini–Hochberg");
    expect(html).not.toContain("Bonferroni");
    expect(html).toContain("西洋占星術の伝統では");

    // TodayStrip is inside <details id="details"> and includes WTI & CP-ANX-W
    const detailsSection = /<details id="details"[\s\S]*?<\/details>/.exec(
      html,
    );
    expect(detailsSection).not.toBeNull();
    const detailsHtml = detailsSection![0];
    const cftcParsed = parseCftcJson(
      JSON.parse(fixtureBuffer("cftc.json").toString("utf8")) as unknown,
    );
    const latestDate =
      cftcParsed["1170E1"][cftcParsed["1170E1"].length - 1].date;
    const expectedCpAnxW = cpAnxW(cftcParsed, latestDate);
    expect(expectedCpAnxW).not.toBeNull();
    expect(detailsHtml).toContain(formatOneDecimal(expectedCpAnxW!.value));
    expect(detailsHtml).toContain("原油WTI");
    expect(summaryHtml).not.toContain("原油WTI");

    // Forbidden colors / words across entire page
    expect(html).not.toMatch(
      /emerald|rose-|red-\d|green-|theme-good|theme-bad|Cloud Paletteでは|当たる|儲かる|買い時|売り時/,
    );
  });

  it("shows 例が少ない and omits event overlay curve when USDJPY sample has fewer than 20 events", async () => {
    vi.stubGlobal("fetch", makeFixtureFetch({ shortUsdJpyHistory: true }));

    const element = await BunsekiDashboardPage({
      searchParams: Promise.resolve({}),
    });
    const html = renderToStaticMarkup(element);
    const summaryHtml = extractSummaryCardHtml(html);

    expect(summaryHtml).toContain("例が少ない");
    expect(summaryHtml).not.toContain('data-hero-line="event-avg"');
    expect(summaryHtml).not.toContain('data-hero-band="event-iqr"');
  });

  it("renders graceful fallback when all fetches fail without leaking market values", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("error", { status: 500 })),
    );

    const element = await BunsekiDashboardPage({
      searchParams: Promise.resolve({}),
    });
    const html = renderToStaticMarkup(element);
    const summaryHtml = extractSummaryCardHtml(html);

    expect(summaryHtml).toContain("取得できませんでした");
    expect(html).toContain("取得できませんでした");
    expect(html).not.toContain("159.");
    expect(html).not.toContain("79.2");
    // Failed rows remain present instead of disappearing
    expect(summaryHtml).toContain('data-hero-row="usdjpy"');
    expect(summaryHtml).toContain('data-hero-row="weather"');
    // Calendar & deadline need no network and still render
    expect(html).toContain("中宮");
    expect(html).toContain("大雪");
    expect(summaryHtml).toContain("確定申告");
  });

  it("keeps all 8 hero rows intact when hourly JMA fetch fails", async () => {
    vi.stubGlobal("fetch", makeFixtureFetch({ failHourly: true }));

    const element = await BunsekiDashboardPage({
      searchParams: Promise.resolve({}),
    });
    const html = renderToStaticMarkup(element);
    const summaryHtml = extractSummaryCardHtml(html);

    expect(summaryHtml.match(/data-hourly-band="true"/g) ?? []).toHaveLength(1);
    const hourlyBlock = extractHourlyBandBlock(summaryHtml);
    expect(hourlyBlock).toContain('data-hourly-failed="true"');
    expect(hourlyBlock).toContain("今日の時間");
    expect(hourlyBlock).toContain(JMA_HOURLY_FAIL_REASON);
    expect(hourlyBlock).not.toContain("<svg");

    const rowIds = Array.from(
      summaryHtml.matchAll(/data-hero-row="([^"]+)"/g),
      (m) => m[1],
    );
    expect(rowIds).toEqual([
      "weather",
      "usdjpy",
      "koyomi-events",
      "rates",
      "cot-jpy",
      "watcher",
      "cpi",
      "housing",
    ]);
    const rowBlocks = extractHeroRowBlocks(summaryHtml);
    expect(rowBlocks.get("weather")).toContain("東京の気温");
    expect(rowBlocks.get("usdjpy")).toContain("159.");
    expect(rowBlocks.get("rates")).toMatch(/米 \d+\.\d+%/);
    expect(rowBlocks.get("rates")).toMatch(/日 \d+\.\d+%/);

    // Indicator overlays on market rows: BB band, MA short/long, key level line, <= 1 shortWord per row/sub-series
    expect(rowBlocks.get("usdjpy")).toContain('data-hero-band="bollinger"');
    expect(rowBlocks.get("usdjpy")).toContain('data-hero-line="ma-short"');
    expect(rowBlocks.get("usdjpy")).toContain('data-hero-line="ma-long"');
    expect(rowBlocks.get("usdjpy")).toContain('data-hero-level="true"');
    expect(rowBlocks.get("rates")).toContain(
      'data-hero-band="bollinger" data-hero-series="us10y"',
    );
    expect(rowBlocks.get("rates")).toContain(
      'data-hero-line="ma-short" data-hero-series="us10y"',
    );
    expect(rowBlocks.get("rates")).toContain(
      'data-hero-line="ma-long" data-hero-series="jp10y"',
    );
    expect(rowBlocks.get("cot-jpy")).toContain('data-hero-band="bollinger"');
    expect(rowBlocks.get("cot-jpy")).toContain('data-hero-line="ma-short"');
    for (const [id, block] of rowBlocks.entries()) {
      if (id === "rates") {
        for (const subId of ["us10y", "jp10y"]) {
          const words =
            block.match(
              new RegExp(
                `data-hero-indicator-word="true" data-hero-series="${subId}"`,
                "g",
              ),
            ) ?? [];
          expect(
            words.length,
            `rates/${subId} <= 1 shortWord`,
          ).toBeLessThanOrEqual(1);
        }
      } else {
        const words = block.match(/data-hero-indicator-word="true"/g) ?? [];
        expect(words.length, `row ${id} <= 1 shortWord`).toBeLessThanOrEqual(1);
      }
    }
    for (const noOverlayId of ["cpi", "housing"]) {
      expect(rowBlocks.get(noOverlayId)).not.toContain(
        'data-hero-band="bollinger"',
      );
      expect(rowBlocks.get(noOverlayId)).not.toContain(
        'data-hero-line="ma-short"',
      );
      expect(rowBlocks.get(noOverlayId)).not.toContain(
        'data-hero-level="true"',
      );
    }
    expect(summaryHtml.split(HERO_NOTE).length - 1).toBe(1);
  });

  it("shows failed decision items in summary card when decision sources fail", async () => {
    vi.stubGlobal("fetch", makeFixtureFetch({ failDecisionSources: true }));

    const element = await BunsekiDashboardPage({
      searchParams: Promise.resolve({}),
    });
    const html = renderToStaticMarkup(element);
    const summaryHtml = extractSummaryCardHtml(html);

    expect(summaryHtml).toContain("取得できませんでした");
    expect(summaryHtml).toContain("景気ウォッチャー南関東DI");
  });

  it("switches region with ?pref=23 (Aichi) and preserves pref in range links with Nagoya wording", async () => {
    vi.stubGlobal("fetch", makeFixtureFetch());

    const element = await BunsekiDashboardPage({
      searchParams: Promise.resolve({ pref: "23" }),
    });
    const html = renderToStaticMarkup(element);
    const summaryHtml = extractSummaryCardHtml(html);

    expect(summaryHtml).toContain("地域：愛知県（?pref）");
    expect(summaryHtml).toContain("名古屋の気温");
    expect(summaryHtml).toContain("晴れ");
    const aichiRows = extractHeroRowBlocks(summaryHtml);
    expect(aichiRows.get("watcher")).toContain("景況感");
    expect(aichiRows.get("watcher")).toContain("東海");
    expect(aichiRows.get("housing")).toContain("マンション");
    expect(aichiRows.get("housing")).toContain("愛知");
    expect(summaryHtml).toContain('data-bunseki-href="/bunseki?pref=23"');
    expect(summaryHtml).toContain(
      'data-bunseki-href="/bunseki?range=1y&amp;pref=23"',
    );
    expect(summaryHtml).toContain(
      'data-bunseki-href="/bunseki?range=5y&amp;pref=23"',
    );
    expect(html).toContain("愛知県 マンション価格指数");
    expect(html).toContain("景気ウォッチャー 東海DI");
  });

  it("shows regional housing scope note for Shimane (?pref=32) and marks missing land price", async () => {
    vi.stubGlobal("fetch", makeFixtureFetch({ failLandPricePrefs: ["32"] }));

    const element = await BunsekiDashboardPage({
      searchParams: Promise.resolve({ pref: "32" }),
    });
    const html = renderToStaticMarkup(element);
    const summaryHtml = extractSummaryCardHtml(html);

    expect(summaryHtml).toContain("地域：島根県（?pref）");
    const shimaneRows = extractHeroRowBlocks(summaryHtml);
    expect(shimaneRows.get("watcher")).toContain("景況感");
    expect(shimaneRows.get("watcher")).toContain("中国");
    expect(html).toContain("この県の系列は公表されていません");
    expect(summaryHtml).toContain("この県の地価：取得できませんでした");
  });

  it("prioritizes registered profile origin over ?pref and shows personal honmei directions", async () => {
    vi.stubGlobal("fetch", makeFixtureFetch());
    mockGetRegisteredProfile.mockResolvedValue({
      origin: {
        lat: 34.6937,
        lon: 135.5023,
        name: "大阪市",
        slug: "registered",
      },
      birthDate: "1990-05-15",
    });

    const element = await BunsekiDashboardPage({
      searchParams: Promise.resolve({ pref: "13" }),
    });
    const html = renderToStaticMarkup(element);
    const summaryHtml = extractSummaryCardHtml(html);

    expect(summaryHtml).toContain("地域：大阪府（登録地）");
    expect(summaryHtml).toContain("プロフィールの登録地を使っています");
    expect(summaryHtml).not.toContain('name="pref"');
    expect(summaryHtml).toContain("大阪の気温");
    expect(summaryHtml).toContain("くもり");
    const osakaRows = extractHeroRowBlocks(summaryHtml);
    expect(osakaRows.get("watcher")).toContain("景況感");
    expect(osakaRows.get("watcher")).toContain("近畿");
    expect(summaryHtml).toContain("あなたの本命星（一白水星）の吉方位は");
    expect(summaryHtml).not.toContain("登録すると表示");
    const osakaHourly = extractHourlyBandBlock(summaryHtml);
    expect(osakaHourly).toContain("大阪");
    expect(osakaHourly).toContain(JIKIBAN_NOTE);
    expect(osakaHourly).toContain(JIKIBAN_TONE_HEX.good);
    expect(osakaHourly).not.toContain(JIKIBAN_COMMON_ONLY_NOTE);
  });

  it("exports noindex robots metadata", () => {
    expect(metadata.robots).toEqual({ index: false, follow: true });
  });

  it("reflects ?range=1y&s=usdjpy,wti in range selection and series toggles", async () => {
    vi.stubGlobal("fetch", makeFixtureFetch());

    const element = await BunsekiDashboardPage({
      searchParams: Promise.resolve({ range: "1y", s: "usdjpy,wti" }),
    });
    const html = renderToStaticMarkup(element);

    expect(html).not.toMatch(/<a[^>]+href="\/bunseki\?/);
    expect(html).toContain('aria-current="page"');
    expect(html).toContain(
      'data-bunseki-href="/bunseki?range=1y&amp;s=usdjpy,wti#timeline"',
    );
    expect(html).toContain("対象期間：1年");
    expect(html).toContain("選択系列：ドル円・原油（WTI）");
    expect(html).toContain(FUTURE_ZOOM_NOTE);
  });

  it("contains no 'use client' directive and no text smaller than 10px in page or bunseki dashboard components", () => {
    const files = [
      "src/app/bunseki/page.tsx",
      "src/components/bunseki/HeroTimeline.tsx",
      "src/components/bunseki/HourlyBand.tsx",
      "src/components/bunseki/ChartReadingSection.tsx",
      "src/components/bunseki/SummaryCard.tsx",
      "src/components/bunseki/ThermometerGauge.tsx",
      "src/components/bunseki/ThermometerSection.tsx",
      "src/components/bunseki/StlSection.tsx",
      "src/components/bunseki/DecisionDetailsSections.tsx",
      "src/components/bunseki/LicenseVerdictsSection.tsx",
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
      "src/lib/bunseki/hourly/jmaHourly.ts",
      "src/lib/bunseki/hourly/jikiban.ts",
      "src/lib/bunseki/hourly/index.ts",
      "src/lib/bunseki/chart/reading.ts",
      "src/lib/bunseki/chart/indicators.ts",
      "src/lib/bunseki/chart/backtest.ts",
      "src/lib/bunseki/chart/timeframe.ts",
      "src/lib/bunseki/thermo/thermometer.ts",
      "src/lib/bunseki/thermo/pca.ts",
      "src/lib/bunseki/thermo/color.ts",
      "src/lib/bunseki/advanced/stl.ts",
      "src/lib/bunseki/advanced/changepoint.ts",
      "src/lib/bunseki/advanced/garch.ts",
      "src/lib/bunseki/advanced/memo.ts",
    ];
    for (const relPath of files) {
      const src = fs.readFileSync(path.join(ROOT, relPath), "utf8");
      expect(src, `${relPath} must not contain 'use client'`).not.toContain(
        "use client",
      );
      if (relPath.endsWith(".tsx")) {
        for (const m of src.matchAll(/text-\[(\d+)px\]/g)) {
          expect(
            Number(m[1]),
            `${relPath} must not have text under 10px`,
          ).toBeGreaterThanOrEqual(10);
        }
      }
    }
  });

  it("switches to ?tf=w with candlesticks, preserves range/pref/s/tf mutually, and shows close-candle legend once", async () => {
    vi.stubGlobal("fetch", makeFixtureFetch());

    const element = await BunsekiDashboardPage({
      searchParams: Promise.resolve({ tf: "w", range: "3m", pref: "23" }),
    });
    const html = renderToStaticMarkup(element);
    const summaryHtml = extractSummaryCardHtml(html);
    const rowBlocks = extractHeroRowBlocks(summaryHtml);

    // tf switcher renders all 4 options and preserves range=3m, s, pref=23
    expect(summaryHtml).toContain('data-hero-tf-switcher="true"');
    expect(summaryHtml).toContain("日足");
    expect(summaryHtml).toContain("週足");
    expect(summaryHtml).toContain("月足");
    expect(summaryHtml).toContain("年足");
    expect(summaryHtml).toContain(
      'data-bunseki-href="/bunseki?pref=23&amp;tf=w"',
    );
    expect(summaryHtml).toContain(
      'data-bunseki-href="/bunseki?pref=23&amp;tf=m"',
    );
    expect(summaryHtml).toContain(
      'data-bunseki-href="/bunseki?pref=23&amp;tf=y"',
    );
    expect(summaryHtml).toMatch(/aria-current="true"[^>]*data-tf-option="w"/);

    // Range links and region form preserve tf=w & pref=23
    expect(summaryHtml).toContain(
      'data-bunseki-href="/bunseki?range=1y&amp;pref=23&amp;tf=w"',
    );
    expect(summaryHtml).toContain(
      'data-bunseki-href="/bunseki?range=5y&amp;pref=23&amp;tf=w"',
    );
    expect(summaryHtml).toContain('name="tf" value="w"');

    // Candlesticks on daily series (usdjpy, rates), NOT on weather/cot/monthly; no event-avg
    expect(rowBlocks.get("usdjpy")).toContain('data-hero-candles="true"');
    const usdjpyCount = /data-candle-count="(\d+)"/.exec(
      rowBlocks.get("usdjpy")!,
    );
    expect(usdjpyCount).not.toBeNull();
    expect(Number(usdjpyCount![1])).toBeGreaterThanOrEqual(12);
    expect(Number(usdjpyCount![1])).toBeLessThanOrEqual(15);
    expect(rowBlocks.get("usdjpy")).not.toContain('data-hero-line="event-avg"');

    expect(rowBlocks.get("rates")).toContain(
      'data-hero-candles="true" data-hero-series="us10y"',
    );
    expect(rowBlocks.get("rates")).toContain(
      'data-hero-candles="true" data-hero-series="jp10y"',
    );
    expect(rowBlocks.get("weather")).not.toContain('data-hero-candles="true"');
    expect(rowBlocks.get("cot-jpy")).not.toContain('data-hero-candles="true"');
    expect(rowBlocks.get("watcher")).toContain(
      'data-hero-draw-as="monthly-points"',
    );

    // Legend includes close-candle note once; HERO_NOTE appears once; no green/red outside koyomi-events
    expect(summaryHtml.split("終値から作成").length - 1).toBe(1);
    expect(summaryHtml).toContain(CANDLE_CLOSE_CAPTION);
    expect(summaryHtml.split(HERO_NOTE).length - 1).toBe(1);
    for (const [id, block] of rowBlocks.entries()) {
      if (id === "koyomi-events") continue;
      expect(block, `tf=w row ${id}`).not.toContain("#15803d");
      expect(block, `tf=w row ${id}`).not.toContain("#b91c1c");
    }
    const withoutNeg = summaryHtml.replaceAll("予測ではありません", "");
    expect(withoutNeg).not.toMatch(
      /予測|見込み|でしょう|目標|買い時|売り時|おすすめ/,
    );
  });

  it("auto-expands ?tf=m and ?tf=y to 5y with range note, monthly/yearly aggregation, and falls back invalid ?tf to d", async () => {
    vi.stubGlobal("fetch", makeFixtureFetch());

    // ?tf=m&range=3m
    const elM = await BunsekiDashboardPage({
      searchParams: Promise.resolve({ tf: "m", range: "3m" }),
    });
    const htmlM = renderToStaticMarkup(elM);
    const summaryM = extractSummaryCardHtml(htmlM);
    const blocksM = extractHeroRowBlocks(summaryM);

    expect(summaryM).toContain("月足は5年表示");
    expect(summaryM).toMatch(
      /aria-current="page"[^>]*data-bunseki-href="\/bunseki\?tf=m"/,
    );
    expect(blocksM.get("usdjpy")).toContain('data-hero-candles="true"');
    const mCount = /data-candle-count="(\d+)"/.exec(blocksM.get("usdjpy")!);
    expect(Number(mCount![1])).toBeGreaterThanOrEqual(58);
    expect(blocksM.get("watcher")).toContain('data-hero-draw-as="monthly"');
    expect(blocksM.get("cpi")).toContain('data-hero-draw-as="monthly"');
    expect(blocksM.get("housing")).toContain('data-hero-draw-as="monthly"');
    expect(summaryM.split("終値から作成").length - 1).toBe(1);
    expect(summaryM.split(HERO_NOTE).length - 1).toBe(1);

    // ?tf=y&range=3m
    const elY = await BunsekiDashboardPage({
      searchParams: Promise.resolve({ tf: "y", range: "3m" }),
    });
    const htmlY = renderToStaticMarkup(elY);
    const summaryY = extractSummaryCardHtml(htmlY);
    const blocksY = extractHeroRowBlocks(summaryY);

    expect(summaryY).toContain("年足は5年表示");
    expect(blocksY.get("usdjpy")).toContain('data-hero-candles="true"');
    const yCount = /data-candle-count="(\d+)"/.exec(blocksY.get("usdjpy")!);
    expect(Number(yCount![1])).toBeGreaterThanOrEqual(5);
    expect(Number(yCount![1])).toBeLessThanOrEqual(7);
    expect(blocksY.get("usdjpy")).toContain('data-hero-band="fan-90"');
    expect(blocksY.get("rates")).toContain("例が少ない");
    expect(blocksY.get("watcher")).toContain('data-hero-draw-as="yearly"');
    expect(blocksY.get("cpi")).toContain('data-hero-draw-as="yearly"');
    expect(blocksY.get("housing")).toContain('data-hero-draw-as="yearly"');
    expect(summaryY.split("終値から作成").length - 1).toBe(1);
    expect(summaryY.split(HERO_NOTE).length - 1).toBe(1);

    // Invalid ?tf=1h falls back to d
    const elInvalid = await BunsekiDashboardPage({
      searchParams: Promise.resolve({ tf: "1h" }),
    });
    const htmlInvalid = renderToStaticMarkup(elInvalid);
    const summaryInvalid = extractSummaryCardHtml(htmlInvalid);
    expect(summaryInvalid).toMatch(
      /aria-current="true"[^>]*data-tf-option="d"/,
    );
    // 日足でも日次の市場系列（ドル円・金利）はローソク足で描く（3か月表示なので密度の条件を満たす）
    expect(summaryInvalid).toContain('data-hero-candles="true"');
    expect(summaryInvalid.split("終値から作成").length - 1).toBe(1);
    expect(summaryInvalid).toContain('data-hero-line="event-avg"');
    // 月足・年足・不正な tf の 3 回、頁を全部描く。手元だけでも 18 秒近くかかり、
    // CI の並列実行では既定の 30 秒を超えて落ちた（2026-12-09、#1985）。
  }, 60_000);

  it("overlays STL trend lines on monthly rows when ?stl=1 and preserves range/pref/tf/s/stl mutually", async () => {
    vi.stubGlobal("fetch", makeFixtureFetch());

    const elStl = await BunsekiDashboardPage({
      searchParams: Promise.resolve({
        range: "1y",
        pref: "23",
        tf: "w",
        s: "usdjpy,temp",
        stl: "1",
      }),
    });
    const htmlStl = renderToStaticMarkup(elStl);
    const summaryStl = extractSummaryCardHtml(htmlStl);
    const blocksStl = extractHeroRowBlocks(summaryStl);

    // Monthly 3 rows render navy solid STL trend overlay (not gold dashed)
    for (const mId of ["watcher", "cpi", "housing"]) {
      const mBlock = blocksStl.get(mId)!;
      expect(mBlock, `${mId} has stl-trend polyline`).toContain(
        'data-hero-line="stl-trend"',
      );
      expect(mBlock).toMatch(/data-hero-line="stl-trend"[^>]*stroke="#1e3a6e"/);
      expect(mBlock).not.toMatch(
        /data-hero-line="stl-trend"[^>]*stroke-dasharray/,
      );
    }
    // Non-monthly rows do not render stl-trend
    expect(blocksStl.get("usdjpy")).not.toContain('data-hero-line="stl-trend"');

    // Toggle link switches off stl while keeping range, s, pref, tf
    expect(summaryStl).toContain("傾向線 切");
    expect(summaryStl).toContain(
      'data-bunseki-href="/bunseki?range=1y&amp;s=usdjpy,temp&amp;pref=23&amp;tf=w"',
    );
    // Range, tf links and region form preserve stl=1
    expect(summaryStl).toContain(
      'data-bunseki-href="/bunseki?range=5y&amp;s=usdjpy,temp&amp;pref=23&amp;tf=w&amp;stl=1"',
    );
    expect(summaryStl).toContain(
      'data-bunseki-href="/bunseki?range=1y&amp;s=usdjpy,temp&amp;pref=23&amp;tf=m&amp;stl=1"',
    );
    expect(summaryStl).toContain('name="stl" value="1"');
    // 地域フォームは正規の順（range, s, pref, tf, stl）で送り、301 を挟まない
    const formOrder = ["range", "s", "pref", "tf", "stl"].map((n) =>
      summaryStl.indexOf(`name="${n}"`),
    );
    expect(formOrder.every((i) => i >= 0)).toBe(true);
    expect([...formOrder].sort((x, y) => x - y)).toEqual(formOrder);
  });

  it("changes ThermometerGauge SVG liquid height, fill color, and active bold zone by level, renders 56-72px SVG, and renders fallback wording", () => {
    const makeResult = (
      level: number,
      word: "冷えている" | "ふつう" | "熱い",
      opts?: {
        limitingLabel?: string;
        limitingLastMonth?: string;
        latestOtherMonth?: string;
      },
    ): ThermometerResult => {
      const toMonth = opts?.limitingLastMonth ?? "2026-10";
      return {
        ok: true,
        scoreHistory: [
          { month: "2026-08", score: -1.4 },
          { month: "2026-09", score: 0.4 },
          { month: toMonth, score: level * 2 - 1 },
        ],
        latest: {
          month: toMonth,
          score: level * 2 - 1,
          percentile: level * 100,
          word,
          level,
        },
        contributors: [
          {
            id: "watcher",
            label: "景況感",
            phrase: "景況感が高め",
            contribution: 0.8,
          },
          {
            id: "usdjpy",
            label: "ドル円",
            phrase: "ドル円が高め",
            contribution: 0.6,
          },
        ],
        loadings: [],
        explained: 0.55,
        series: [],
        period: { from: "2023-01", to: toMonth },
        nMonths: 46,
        dropped: [],
        limitingSeries: {
          id: "housing",
          label: opts?.limitingLabel ?? "マンション価格（東京都）",
          lastMonth: toMonth,
        },
        latestOtherMonth: opts?.latestOtherMonth ?? toMonth,
        note: THERMO_NOTE,
      };
    };

    const coldHtml = renderToStaticMarkup(
      <ThermometerGauge thermometer={makeResult(0.1, "冷えている")} />,
    );
    const normalHtml = renderToStaticMarkup(
      <ThermometerGauge thermometer={makeResult(0.64, "ふつう")} />,
    );
    const hotHtml = renderToStaticMarkup(
      <ThermometerGauge thermometer={makeResult(0.9, "熱い")} />,
    );

    const attr = (tag: string, name: string) =>
      new RegExp(`${name}="([^"]+)"`).exec(tag)?.[1];

    const svgTag = /<svg[^>]*data-thermo-svg="true"[^>]*>/.exec(normalHtml);
    expect(svgTag).not.toBeNull();
    const svgHeight = Number(attr(svgTag![0], "height"));
    const svgWidth = Number(attr(svgTag![0], "width"));
    expect(svgHeight).toBeGreaterThanOrEqual(56);
    expect(svgHeight).toBeLessThanOrEqual(72);
    expect(svgWidth).toBeGreaterThanOrEqual(30);
    expect(svgWidth).toBeLessThanOrEqual(38);

    const coldRect = /<rect[^>]*data-thermo-liquid="true"[^>]*>/.exec(coldHtml);
    const hotRect = /<rect[^>]*data-thermo-liquid="true"[^>]*>/.exec(hotHtml);
    expect(coldRect).not.toBeNull();
    expect(hotRect).not.toBeNull();

    expect(Number(attr(hotRect![0], "height"))).toBeGreaterThan(
      Number(attr(coldRect![0], "height")),
    );
    expect(Number(attr(hotRect![0], "y"))).toBeLessThan(
      Number(attr(coldRect![0], "y")),
    );
    expect(attr(coldRect![0], "fill")).toBe(thermoColor(0.1));
    expect(attr(hotRect![0], "fill")).toBe(thermoColor(0.9));
    expect(attr(coldRect![0], "fill")).not.toBe(attr(hotRect![0], "fill"));

    // All 3 zone labels exist and ONLY the active zone is bold
    const assertZoneBold = (html: string, expectedZone: string) => {
      expect(html).toContain(`data-thermo-zone="${expectedZone}"`);
      expect(html).toContain('data-thermo-marker="true"');
      expect(html).toContain(">いま<");
      for (const label of ["熱い", "ふつう", "冷えている"]) {
        expect(html).toContain(label);
      }
      const zoneSpans = Array.from(
        html.matchAll(
          /<span[^>]*data-thermo-zone-label="(hot|normal|cold)"[^>]*>/g,
        ),
      );
      expect(zoneSpans).toHaveLength(3);
      for (const m of zoneSpans) {
        const z = m[1];
        const tag = m[0];
        if (z === expectedZone) {
          expect(tag).toContain('data-thermo-zone-active="true"');
          expect(tag).toContain("font-bold");
        } else {
          expect(tag).toContain('data-thermo-zone-active="false"');
          expect(tag).not.toContain("font-bold");
        }
      }
    };
    assertZoneBold(coldHtml, "cold");
    assertZoneBold(normalHtml, "normal");
    assertZoneBold(hotHtml, "hot");

    expect(coldHtml).toContain("全体の温度：冷えている");
    expect(normalHtml).toContain("分位 64%");
    expect(hotHtml).toContain("全体の温度：熱い");
    expect(hotHtml).toContain("景況感が高め・ドル円が高め");
    expect(coldHtml.match(/data-thermo-tick="true"/g) ?? []).toHaveLength(3);

    const insuffHtml = renderToStaticMarkup(
      <ThermometerGauge thermometer={null} failed={false} />,
    );
    expect(insuffHtml).toContain("全体の温度：例が少ない");
    expect(insuffHtml).not.toContain('data-thermo-marker="true"');
    expect(insuffHtml).not.toContain('data-thermo-zone-active="true"');

    const failedHtml = renderToStaticMarkup(
      <ThermometerGauge thermometer={null} failed={true} />,
    );
    expect(failedHtml).toContain("全体の温度：取得できませんでした");

    // ThermometerSection: thick navy line, latest gold dot + いま, pending publication notice & no forbidden words
    const pendingSectionHtml = renderToStaticMarkup(
      <ThermometerSection
        thermometer={makeResult(0.64, "ふつう", {
          limitingLabel: "マンション価格（東京都）",
          limitingLastMonth: "2026-04",
          latestOtherMonth: "2026-10",
        })}
      />,
    );
    const lineTag = /<polyline[^>]*data-thermo-history-line="true"[^>]*>/.exec(
      pendingSectionHtml,
    );
    expect(lineTag).not.toBeNull();
    const strokeW = Number(attr(lineTag![0], "stroke-width"));
    expect(strokeW).toBeGreaterThanOrEqual(2.5);
    expect(strokeW).toBeLessThanOrEqual(3);
    expect(lineTag![0]).toContain('vector-effect="non-scaling-stroke"');
    expect(pendingSectionHtml).toContain('data-thermo-latest-dot="true"');
    expect(pendingSectionHtml).toContain('data-thermo-latest-label="true"');
    expect(pendingSectionHtml).toContain(
      "2026-05〜2026-10 はマンション価格（東京都）の発表待ちのため、温度計はまだ計算できません",
    );

    // When all series end at the same month, pending notice is omitted
    const syncedSectionHtml = renderToStaticMarkup(
      <ThermometerSection
        thermometer={makeResult(0.64, "ふつう", {
          limitingLastMonth: "2026-10",
          latestOtherMonth: "2026-10",
        })}
      />,
    );
    expect(syncedSectionHtml).not.toContain('data-thermo-pending="true"');
    expect(syncedSectionHtml).not.toContain("発表待ち");

    // No forbidden words in ThermometerGauge or ThermometerSection
    const combinedPlain = (
      coldHtml +
      normalHtml +
      hotHtml +
      pendingSectionHtml
    ).replace(/<[^>]+>/g, " ");
    for (const w of [
      "予測",
      "見込み",
      "でしょう",
      "目標",
      "買い",
      "売り",
      "チャンス",
      "おすすめ",
    ]) {
      expect(combinedPlain, `forbidden word "${w}"`).not.toContain(w);
    }
  });
});
