import fs from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import BunsekiDashboardPage from "@/app/bunseki/page";
import { WATCHER_SA_XLSX_URL } from "@/lib/bunseki/cabinetWatcher";
import { cpAnxW, formatOneDecimal } from "@/lib/bunseki/cpAnxW";
import { CPI_2020_BASE_URL, CPI_2025_BASE_URL } from "@/lib/bunseki/cpiItems";
import { parseCftcJson } from "@/lib/bunseki/marketParsers";
import { __resetMarketCacheForTests } from "@/lib/bunseki/marketSources";
import { MLIT_HOUSING_PAGE_URL } from "@/lib/bunseki/mlitHousing";
import { buildTodayBoard } from "@/lib/todayDirections";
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

function makeFixtureFetch(opts?: { failDecisionSources?: boolean }) {
  const h10 = fixtureBuffer("fed-h10.csv");
  const h10History = fixtureBuffer("fed-h10-history-jpy.csv");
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
      if (url.includes("L02-26_23_GML.zip")) {
        return new Response(new Uint8Array(land26), { status: 200 });
      }
      if (url.includes("L02-25_23_GML.zip")) {
        return new Response(new Uint8Array(land25), { status: 200 });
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
  it("renders compact summary card with today spotlight, 14 closed top-level details, TodayStrip inside details, license verdicts, and no forbidden words or duplicate disclaimers", async () => {
    vi.stubGlobal("fetch", makeFixtureFetch());

    const element = await BunsekiDashboardPage({
      searchParams: Promise.resolve({}),
    });
    const html = renderToStaticMarkup(element);
    const summaryHtml = extractSummaryCardHtml(html);

    // (a) Summary card sections, order, detail links & line count bounds
    expect(summaryHtml).toContain("いまの要点");
    expect(summaryHtml).toContain("今日");
    expect(summaryHtml).toContain("次に決める時期");
    expect(summaryHtml).toContain("いま目立つ関係（過去の傾向・");
    expect(summaryHtml).toContain("次に来るイベント（ドル円の過去5年）");

    // Section order: 今日 -> 次に決める時期 -> いま目立つ関係 -> 次に来るイベント
    const idxToday = summaryHtml.indexOf(">今日<");
    const idxDecision = summaryHtml.indexOf(">次に決める時期<");
    const idxCorr = summaryHtml.indexOf(">いま目立つ関係");
    const idxEvents = summaryHtml.indexOf(">次に来るイベント");
    expect(idxToday).toBeGreaterThan(-1);
    expect(idxDecision).toBeGreaterThan(idxToday);
    expect(idxCorr).toBeGreaterThan(idxDecision);
    expect(idxEvents).toBeGreaterThan(idxCorr);

    // Today spotlight matches stubbed JMA Nagoya forecast and buildTodayBoard
    expect(summaryHtml).toContain("名古屋は晴れ、最高15℃（降水10%）");
    const board = buildTodayBoard(new Date("2026-12-05T10:00:00+09:00"));
    const expectedDirection =
      board.common.length > 0
        ? `避けたい方位は${board.common.map((c) => `${c.label}（${c.reason}）`).join("・")}。吉方位は本命星で異なる`
        : "全員に共通の避けたい方位はない。吉方位は本命星で異なる";
    expect(summaryHtml).toContain(expectedDirection);

    // No per-row 「詳細」 links; 5 「詳細↓」 links (2 in 今日 + 3 section-level)
    expect(summaryHtml.match(/>詳細<\/a>/g) ?? []).toHaveLength(0);
    expect(summaryHtml.match(/>詳細↓<\/a>/g) ?? []).toHaveLength(5);
    expect(summaryHtml).toContain('href="#weather"');
    expect(summaryHtml).toContain('href="#calendar"');
    expect(summaryHtml).toContain('href="#move"');
    expect(summaryHtml).toContain('href="#correlation"');
    expect(summaryHtml).toContain('href="#events"');
    // Uses plain short format rather than verbose correlation/event text
    expect(summaryHtml).not.toContain("同じ向きに動きやすい");
    expect(summaryHtml).not.toContain("逆向きに動きやすい");
    expect(summaryHtml).not.toContain("やや強い逆");
    expect(summaryHtml).not.toContain("やや強い同じ向き");
    expect(summaryHtml).not.toContain("差ははっきりしない");

    const decisionSectionMatch = /次に決める時期[\s\S]*?いま目立つ関係/.exec(
      summaryHtml,
    );
    expect(decisionSectionMatch).not.toBeNull();
    const decisionLis = decisionSectionMatch![0].match(/<li\b/g) ?? [];
    expect(decisionLis.length).toBeGreaterThan(0);
    expect(decisionLis.length).toBeLessThanOrEqual(7);

    const corrSectionMatch = /いま目立つ関係[\s\S]*?次に来るイベント/.exec(
      summaryHtml,
    );
    expect(corrSectionMatch).not.toBeNull();
    const corrLis = corrSectionMatch![0].match(/<li\b/g) ?? [];
    expect(corrLis.length).toBeLessThanOrEqual(3);
    expect(corrSectionMatch![0]).not.toMatch(/[−+]?0\.\d+|n=\d+|p\s*[=＜<]|%/);

    const eventSectionMatch = /次に来るイベント[\s\S]*$/.exec(summaryHtml);
    expect(eventSectionMatch).not.toBeNull();
    const eventLis = eventSectionMatch![0].match(/<li\b/g) ?? [];
    expect(eventLis.length).toBeGreaterThan(0);
    expect(eventLis.length).toBeLessThanOrEqual(3);
    expect(eventSectionMatch![0]).toMatch(
      /ドル円(は過去に(上がりやすい|下がりやすい)傾向(がある|は見られない)|に差があるように見えるが、偶然の可能性がある|の過去データは件数が足りない)/,
    );

    // Decision category labels appear in the summary card
    for (const category of [
      "引越し・旅行",
      "資産の見直し",
      "住宅ローン（長期金利）",
      "大きな買い物",
      "税・制度の期限",
      "景況感",
      "マンション・地価",
    ]) {
      expect(summaryHtml).toContain(category);
    }

    // (b) 14 top-level details (weather + calendar + 12 existing), all closed by default
    const topDetailsIds = [
      "weather",
      "calendar",
      "timeline",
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
    expect(topDetailsMatches).toHaveLength(14);

    const openDetailsMatches =
      html.match(/<details\b[^>]*\bopen(?:\s|>|=)/g) ?? [];
    expect(openDetailsMatches).toHaveLength(0);

    // (c) Forbidden predictive words absent from summary card
    const summaryForbidden = [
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
        summaryHtml,
        `summary card must not contain "${word}"`,
      ).not.toContain(word);
    }
    // Disclaimers appear exactly once each in the first card
    expect(summaryHtml.match(/占い上の目安/g) ?? []).toHaveLength(1);
    expect(summaryHtml.match(/投資助言ではありません/g) ?? []).toHaveLength(1);
    expect(summaryHtml.match(/相関は因果ではありません/g) ?? []).toHaveLength(
      1,
    );

    // (d) 「投資助言ではありません」 appears exactly once across the entire page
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
    expect(html).toContain("range=3m");
    expect(html).toContain("range=1y");
    expect(html).toContain("range=5y");
    expect(html).toContain("原油（WTI）");
    expect(html).toContain("愛知県 マンション価格指数");
    expect(html).toContain("景気ウォッチャー 東海DI");
    expect(html).toContain("CPI 自動車");
    expect(html).toContain("zスコア重ね描き");
    expect(html).toContain("天文（計算の事実）");
    expect(html).toContain("水星逆行（天文の事実：見かけの逆行）");
    expect(html).toContain("2025年以降のみ表示");

    // Correlation matrix & Event comparison tables & Astro reference
    expect(html).toContain("相関の表（変化どうし）");
    expect(html).toContain("全13系列");
    expect(html).toContain("イベントの日とそれ以外の日");
    expect(html).toContain("Bonferroni");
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
    // Calendar & deadline need no network and still render
    expect(html).toContain("中宮");
    expect(html).toContain("大雪");
    expect(summaryHtml).toContain("確定申告");
  });

  it("shows failed decision items in summary card when decision sources fail", async () => {
    vi.stubGlobal("fetch", makeFixtureFetch({ failDecisionSources: true }));

    const element = await BunsekiDashboardPage({
      searchParams: Promise.resolve({}),
    });
    const html = renderToStaticMarkup(element);
    const summaryHtml = extractSummaryCardHtml(html);

    expect(summaryHtml).toContain("取得できませんでした");
    expect(summaryHtml).toContain("景気ウォッチャー東海DI");
  });

  it("reflects ?range=3m&s=usdjpy,wti in range selection and series toggles", async () => {
    vi.stubGlobal("fetch", makeFixtureFetch());

    const element = await BunsekiDashboardPage({
      searchParams: Promise.resolve({ range: "3m", s: "usdjpy,wti" }),
    });
    const html = renderToStaticMarkup(element);

    expect(html).toContain('aria-current="page"');
    expect(html).toContain(
      'href="/bunseki?range=3m&amp;s=usdjpy,wti#timeline"',
    );
    expect(html).toContain("対象期間：3か月");
    expect(html).toContain("選択系列：ドル円・原油（WTI）");
  });

  it("contains no 'use client' directive in page or bunseki dashboard components", () => {
    const files = [
      "src/app/bunseki/page.tsx",
      "src/components/bunseki/SummaryCard.tsx",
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
    ];
    for (const relPath of files) {
      const src = fs.readFileSync(path.join(ROOT, relPath), "utf8");
      expect(src, `${relPath} must not contain 'use client'`).not.toContain(
        "use client",
      );
    }
  });
});
