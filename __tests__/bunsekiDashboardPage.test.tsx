import fs from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import BunsekiDashboardPage from "@/app/bunseki/page";
import { cpAnxW, formatOneDecimal } from "@/lib/bunseki/cpAnxW";
import { parseCftcJson } from "@/lib/bunseki/marketParsers";
import { __resetMarketCacheForTests } from "@/lib/bunseki/marketSources";

const FIXTURES_DIR = path.join(__dirname, "fixtures", "bunseki");
const ROOT = process.cwd();

function fixtureBuffer(name: string): Buffer {
  return fs.readFileSync(path.join(FIXTURES_DIR, name));
}

function makeFixtureFetch() {
  const h10 = fixtureBuffer("fed-h10.csv");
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

    if (url.includes("federalreserve.gov")) {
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
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("BunsekiDashboardPage", () => {
  it("renders all 6 market tiles and CP-ANX-W breakdown from fixtures without forbidden colors or words", async () => {
    vi.stubGlobal("fetch", makeFixtureFetch());

    const element = await BunsekiDashboardPage();
    const html = renderToStaticMarkup(element);

    const svgMatches = html.match(/<svg\b/g) ?? [];
    expect(svgMatches.length).toBeGreaterThanOrEqual(6);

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
    expect(html).toContain("投資助言ではありません");
    expect(html).toContain("掲載していない指標");
    expect(html).toContain("VIX 指数");

    expect(html).not.toMatch(
      /emerald|rose-|red-\d|green-|theme-good|theme-bad/,
    );
    expect(html).not.toMatch(/当たる|儲かる|買い時|売り時/);
  });

  it("renders graceful fallback with no charts or fabricated values when all fetches fail", async () => {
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
  });

  it("contains no 'use client' directive in page or bunseki dashboard components", () => {
    const files = [
      "src/app/bunseki/page.tsx",
      "src/components/bunseki/Sparkline.tsx",
      "src/components/bunseki/MarketTile.tsx",
      "src/components/bunseki/CpAnxWBreakdown.tsx",
    ];
    for (const relPath of files) {
      const src = fs.readFileSync(path.join(ROOT, relPath), "utf8");
      expect(src, `${relPath} must not contain 'use client'`).not.toContain(
        "use client",
      );
    }
  });
});
