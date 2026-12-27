import fs from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import BunsekiDashboardPage, { metadata } from "@/app/bunseki/page";
import { WATCHER_SA_XLSX_URL } from "@/lib/bunseki/cabinetWatcher";
import { __resetMarketCacheForTests } from "@/lib/bunseki/marketSources";

const FIXTURES_DIR = path.join(__dirname, "fixtures", "bunseki");

function fixtureBuffer(name: string): Buffer {
  return fs.readFileSync(path.join(FIXTURES_DIR, name));
}

function buildSyntheticH15HistoryCsv(): string {
  const rows = [
    '"Series Description","Market yield on U.S. Treasury securities at 10-year constant maturity, quoted on investment basis"',
    '"Unit:","Percent:_Per_Year"',
    '"Multiplier:","1"',
    '"Currency:","NA"',
    '"Unique Identifier: ","H15/H15/RIFLGFCY10_N.B"',
    '"Time Period","RIFLGFCY10_N.B"',
  ];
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

function mockFourIndicatorFetch(calledUrls: string[]): typeof fetch {
  const h10Hist = fs.readFileSync(
    path.join(FIXTURES_DIR, "fed-h10-history-jpy.csv"),
    "utf8",
  );
  const h15Hist = buildSyntheticH15HistoryCsv();
  const mofAll = fixtureBuffer("mof-jgbcm.csv");
  const mofCur = fixtureBuffer("mof-jgbcm-current.csv");
  const watcherBuf = fixtureBuffer("cabinet-watcher-sa-sample.xlsx");

  return (async (input: string | URL | Request) => {
    const url = typeof input === "string" ? input : input.toString();
    calledUrls.push(url);

    if (url.includes("federalreserve.gov") && url.includes("rel=H10")) {
      return new Response(h10Hist, { status: 200 });
    }
    if (url.includes("federalreserve.gov") && url.includes("rel=H15")) {
      return new Response(h15Hist, { status: 200 });
    }
    if (url.includes("jgbcm_all.csv")) {
      return new Response(new Uint8Array(mofAll), { status: 200 });
    }
    if (url.includes("jgbcm.csv")) {
      return new Response(new Uint8Array(mofCur), { status: 200 });
    }
    if (url === WATCHER_SA_XLSX_URL) {
      return new Response(new Uint8Array(watcherBuf), { status: 200 });
    }
    return new Response("not found", { status: 404 });
  }) as unknown as typeof fetch;
}

describe("/bunseki compressed dashboard (Phase 2-A)", () => {
  beforeEach(() => {
    __resetMarketCacheForTests();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    __resetMarketCacheForTests();
  });

  it("keeps canonical /bunseki and noindex, follow metadata", () => {
    expect(metadata.alternates?.canonical).toBe("/bunseki");
    expect(metadata.robots).toEqual({ index: false, follow: true });
  });

  it("renders major 4 indicators, #money-flow, and #life-calculators with at most 5 external fetches", async () => {
    const calledUrls: string[] = [];
    vi.stubGlobal("fetch", mockFourIndicatorFetch(calledUrls));

    const el = await BunsekiDashboardPage({});
    const html = renderToStaticMarkup(el);

    // 外部 fetch は主要4指標の最小5件（FRB H10, FRB H15, MOF×2, 内閣府 Watcher×1）のみ
    expect(calledUrls.length).toBeLessThanOrEqual(5);
    expect(calledUrls.some((u) => u.includes("cftc.gov"))).toBe(false);
    expect(calledUrls.some((u) => u.includes("nlftp.mlit.go.jp"))).toBe(false);
    expect(calledUrls.some((u) => u.includes("amedas"))).toBe(false);
    expect(calledUrls.some((u) => u.includes("data.jma.go.jp"))).toBe(false);
    expect(calledUrls.some((u) => u.includes("fred.stlouisfed.org"))).toBe(
      false,
    );

    // 公式LINEリッチメニュー導線のアンカー維持
    expect(html).toContain('id="money-flow"');
    expect(html).toContain('id="life-calculators"');
    expect(html).toContain('id="key-indicators"');

    // 主要4指標カードの表示
    expect(html).toContain('data-indicator-card="usdjpy"');
    expect(html).toContain('data-indicator-card="jp10y"');
    expect(html).toContain('data-indicator-card="us10y"');
    expect(html).toContain('data-indicator-card="watcher"');
    expect(html).toContain("ドル円");
    expect(html).toContain("日本 10年国債利回り");
    expect(html).toContain("米国 10年国債利回り");
    expect(html).toContain("景気ウォッチャー調査");

    // 暮らしの試算と日本のお金の流れが存在すること
    expect(html).toContain("暮らしの試算");
    expect(html).toContain("日本のお金の流れ");
    expect(html).toContain("毎月返済");

    // ブランド規約：「Cloud Paletteでは」禁止
    expect(html).not.toContain("Cloud Paletteでは");

    // 2回目の描画はサーバーキャッシュに当たり外部 fetch 0件
    const beforeWarm = calledUrls.length;
    await BunsekiDashboardPage({});
    expect(calledUrls.length).toBe(beforeWarm);
  });

  it("shows fallback message without guessing when all external fetches fail", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("error", { status: 503 })),
    );

    const el = await BunsekiDashboardPage({});
    const html = renderToStaticMarkup(el);

    expect(html).toContain('id="key-indicators"');
    expect(html).toContain('id="money-flow"');
    expect(html).toContain('id="life-calculators"');
    expect(html).toContain("取得できませんでした");
    expect(html).toContain("基準日なし");
  });
});
