import fs from "node:fs";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  SOURCE_INFO,
  WATCHER_SA_XLSX_URL,
  fetchCabinetWatcher,
  watcherForRegion,
} from "@/lib/bunseki/cabinetWatcher";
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

describe("cabinetWatcher", () => {
  it("parses seasonally adjusted current and outlook DI for national and Tokai from real fixture", async () => {
    const xlsxBuf = readFixture("cabinet-watcher-sa-sample.xlsx");
    const mockFetch = vi.fn(async (input: string | URL | Request) => {
      const url =
        typeof input === "string"
          ? input
          : input instanceof URL
            ? input.href
            : input.url;
      if (url === WATCHER_SA_XLSX_URL) {
        return new Response(new Uint8Array(xlsxBuf), { status: 200 });
      }
      return new Response("not found", { status: 404 });
    });
    vi.stubGlobal("fetch", mockFetch);

    const fixedNow = () => Date.parse("2026-12-05T03:00:00.000Z");
    const res = await fetchCabinetWatcher(fixedNow);
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.data.from).toBe("2024-01-01");
    expect(res.data.to).toBe("2026-10-01");
    expect(res.data.fetchedAt).toBe("2026-12-05T03:00:00.000Z");

    // 現状判断DI（季節調整値）
    expect(res.data.current.national.n).toBe(34);
    expect(res.data.current.national.latest).toEqual({
      date: "2026-10-01",
      value: 46.1,
    });
    expect(res.data.current.national.prevMonthDiff).toBeCloseTo(-0.9, 2);

    expect(res.data.current.tokai.n).toBe(34);
    expect(res.data.current.tokai.latest).toEqual({
      date: "2026-10-01",
      value: 44.1,
    });
    expect(res.data.current.tokai.prevMonthDiff).toBeCloseTo(-1.4, 2);

    // 先行き判断DI（季節調整値）
    expect(res.data.outlook.national.n).toBe(34);
    expect(res.data.outlook.national.latest).toEqual({
      date: "2026-10-01",
      value: 46.5,
    });
    expect(res.data.outlook.national.prevMonthDiff).toBeCloseTo(-0.9, 2);

    expect(res.data.outlook.tokai.n).toBe(34);
    expect(res.data.outlook.tokai.latest).toEqual({
      date: "2026-10-01",
      value: 42.9,
    });
    expect(res.data.outlook.tokai.prevMonthDiff).toBeCloseTo(-3.8, 2);

    // byRegion / watcherForRegion: fixture has all 12 regions including tokai and minamikanto
    expect(watcherForRegion(res.data, "tokai")?.current.latest).toEqual({
      date: "2026-10-01",
      value: 44.1,
    });
    expect(watcherForRegion(res.data, "minamikanto")?.current.latest).toEqual({
      date: "2026-10-01",
      value: 48.2,
    });
    expect(
      watcherForRegion({ ...res.data, byRegion: {} }, "minamikanto"),
    ).toBeNull();

    // 2nd call hits cache without extra fetch
    const res2 = await fetchCabinetWatcher(fixedNow);
    expect(res2.ok).toBe(true);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("returns ok:false on HTTP failure or corrupted xlsx", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("error", { status: 500 })),
    );
    expect(await fetchCabinetWatcher()).toEqual({
      ok: false,
      reason: "取得できませんでした",
    });

    __resetMarketCacheForTests();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("corrupted", { status: 200 })),
    );
    expect(await fetchCabinetWatcher()).toEqual({
      ok: false,
      reason: "取得できませんでした",
    });
  });

  it("has https SOURCE_INFO URLs and DI=50 benchmark note", () => {
    expect(SOURCE_INFO.url.startsWith("https://")).toBe(true);
    expect(SOURCE_INFO.termsUrl).toBe("https://www.cao.go.jp/notice/rule.html");
    expect(SOURCE_INFO.termsLabel).toContain("PDL1.0");
    expect(SOURCE_INFO.note).toContain("50");
    expect(SOURCE_INFO.note).toContain("横ばい");
  });
});
