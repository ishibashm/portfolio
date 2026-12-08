import fs from "node:fs";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  __resetMarketCacheForTests,
  fetchJp10y,
  fetchJp10yHistory,
  fetchUs10yHistory,
  fetchUsdJpyHistory,
  getMarketSnapshot,
} from "@/lib/bunseki/marketSources";

const FIXTURES_DIR = path.join(__dirname, "fixtures", "bunseki");
const SRC_DIR = path.join(__dirname, "..", "src", "lib", "bunseki");

function fixtureBuffer(name: string): Buffer {
  return fs.readFileSync(path.join(FIXTURES_DIR, name));
}

function makeFixtureFetch(opts?: { failFrb?: boolean }) {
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
      if (opts?.failFrb) {
        return new Response("upstream error", { status: 500 });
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
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("marketSources", () => {
  it("loads all 6 tiles from mocked fixtures with expected latest values", async () => {
    vi.stubGlobal("fetch", makeFixtureFetch());

    const snap = await getMarketSnapshot();
    expect(snap.tiles).toHaveLength(6);
    expect(snap.cot.ok).toBe(true);

    const byId = Object.fromEntries(snap.tiles.map((t) => [t.info.id, t]));

    expect(byId["usdjpy"].result.ok).toBe(true);
    if (byId["usdjpy"].result.ok) {
      const obs = byId["usdjpy"].result.data.obs;
      expect(obs[obs.length - 1].value).toBe(159.28);
    }

    expect(byId["jp10y"].result.ok).toBe(true);
    if (byId["jp10y"].result.ok) {
      const obs = byId["jp10y"].result.data.obs;
      expect(obs.find((o) => o.date === "2026-12-01")?.value).toBe(2.724);
      expect(obs[obs.length - 1].value).toBe(2.81);
    }

    expect(byId["us10y"].result.ok).toBe(true);
    if (byId["us10y"].result.ok) {
      const obs = byId["us10y"].result.data.obs;
      expect(obs[obs.length - 1].value).toBe(5.08);
    }

    for (const id of ["cot-vix", "cot-es", "cot-jpy"] as const) {
      const tile = byId[id];
      expect(tile.result.ok).toBe(true);
      if (tile.result.ok) {
        expect(tile.result.data.obs).toHaveLength(53);
        // Values are percent (r * 100), so magnitude should be > 1 for these fixtures
        const lastVal =
          tile.result.data.obs[tile.result.data.obs.length - 1].value;
        expect(Math.abs(lastVal)).toBeGreaterThan(1);
      }
    }
  });

  it("returns failure results without throwing when all fetches fail", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("error", { status: 500 })),
    );

    const snap = await getMarketSnapshot();
    expect(snap.cot).toEqual({ ok: false, reason: "取得できませんでした" });
    for (const tile of snap.tiles) {
      expect(tile.result).toEqual({
        ok: false,
        reason: "取得できませんでした",
      });
    }
  });

  it("isolates FRB failures so jp10y and cot tiles still succeed", async () => {
    vi.stubGlobal("fetch", makeFixtureFetch({ failFrb: true }));

    const snap = await getMarketSnapshot();
    const byId = Object.fromEntries(snap.tiles.map((t) => [t.info.id, t]));

    expect(byId["usdjpy"].result).toEqual({
      ok: false,
      reason: "取得できませんでした",
    });
    expect(byId["us10y"].result).toEqual({
      ok: false,
      reason: "取得できませんでした",
    });
    expect(byId["jp10y"].result.ok).toBe(true);
    expect(byId["cot-vix"].result.ok).toBe(true);
    expect(byId["cot-es"].result.ok).toBe(true);
    expect(byId["cot-jpy"].result.ok).toBe(true);
    expect(snap.cot.ok).toBe(true);
  });

  it("retries once when the Fed returns HTTP 200 with an empty body and succeeds on retry", async () => {
    vi.useFakeTimers();
    const baseFetch = makeFixtureFetch();
    let h10Calls = 0;

    const mockFetch = vi.fn(async (input: string | URL | Request) => {
      const url =
        typeof input === "string"
          ? input
          : input instanceof URL
            ? input.href
            : input.url;
      if (url.includes("federalreserve.gov") && url.includes("rel=H10")) {
        h10Calls += 1;
        if (h10Calls === 1) {
          return new Response("", { status: 200 });
        }
      }
      return baseFetch(input);
    });
    vi.stubGlobal("fetch", mockFetch);

    const promise = getMarketSnapshot();
    await vi.advanceTimersByTimeAsync(700);
    const snap = await promise;

    const byId = Object.fromEntries(snap.tiles.map((t) => [t.info.id, t]));
    expect(h10Calls).toBe(2);
    expect(byId["usdjpy"].result.ok).toBe(true);
    if (byId["usdjpy"].result.ok) {
      const obs = byId["usdjpy"].result.data.obs;
      expect(obs[obs.length - 1].value).toBe(159.28);
    }
  });

  it("retries up to 2 times when the Fed returns two empty bodies followed by a good response", async () => {
    vi.useFakeTimers();
    const baseFetch = makeFixtureFetch();
    let h10Calls = 0;

    const mockFetch = vi.fn(async (input: string | URL | Request) => {
      const url =
        typeof input === "string"
          ? input
          : input instanceof URL
            ? input.href
            : input.url;
      if (url.includes("federalreserve.gov") && url.includes("rel=H10")) {
        h10Calls += 1;
        if (h10Calls <= 2) {
          return new Response("", { status: 200 });
        }
      }
      return baseFetch(input);
    });
    vi.stubGlobal("fetch", mockFetch);

    const promise = getMarketSnapshot();
    await vi.advanceTimersByTimeAsync(600 + 1800 + 100);
    const snap = await promise;

    const byId = Object.fromEntries(snap.tiles.map((t) => [t.info.id, t]));
    expect(h10Calls).toBe(3);
    expect(byId["usdjpy"].result.ok).toBe(true);
  });

  it("fetches and caches 20y USD/JPY history via fetchUsdJpyHistory", async () => {
    const historyCsv = fixtureBuffer("fed-h10-history-jpy.csv");
    let capturedUrl = "";
    const mockFetch = vi.fn(async (input: string | URL | Request) => {
      capturedUrl =
        typeof input === "string"
          ? input
          : input instanceof URL
            ? input.href
            : input.url;
      return new Response(new Uint8Array(historyCsv), { status: 200 });
    });
    vi.stubGlobal("fetch", mockFetch);

    const now = new Date("2026-12-05T10:00:00+09:00");
    const res = await fetchUsdJpyHistory(now);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data).toHaveLength(5275);
      expect(res.data[0].date).toBe("2005-11-01");
      expect(res.data[res.data.length - 1].date).toBe("2026-11-23");
    }
    expect(capturedUrl).toContain("from=11/01/2005");
    expect(capturedUrl).toContain("to=12/31/2026");

    // Second call uses cache
    const res2 = await fetchUsdJpyHistory(now);
    expect(res2.ok).toBe(true);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("fetches and caches US 10Y history via fetchUs10yHistory", async () => {
    const lines = [
      "Series Description,Market Yield on U.S. Treasury Securities at 10-Year Constant Maturity",
      "Unit:,Percent:_Per_Year",
      "Multiplier:,1",
      "Currency:,NA",
      "Unique Identifier:,H15/H15/RIFLGFCY10_N.B",
      "Time Period,RIFLGFCY10_N.B",
    ];
    const startMs = Date.UTC(2020, 0, 2);
    for (let i = 0; i < 1100; i++) {
      const dt = new Date(startMs + i * 86_400_000);
      const y = dt.getUTCFullYear();
      const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
      const d = String(dt.getUTCDate()).padStart(2, "0");
      lines.push(`${y}-${m}-${d},${(1.5 + (i % 30) * 0.1).toFixed(2)}`);
    }
    const csv = lines.join("\n");
    let capturedUrl = "";
    const mockFetch = vi.fn(async (input: string | URL | Request) => {
      capturedUrl =
        typeof input === "string"
          ? input
          : input instanceof URL
            ? input.href
            : input.url;
      return new Response(csv, { status: 200 });
    });
    vi.stubGlobal("fetch", mockFetch);

    const now = new Date("2026-12-05T10:00:00+09:00");
    const res = await fetchUs10yHistory(now);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data).toHaveLength(1100);
    }
    expect(capturedUrl).toContain("rel=H15");
    expect(capturedUrl).toContain("from=01/01/2020");
    expect(capturedUrl).toContain("to=12/31/2026");

    const res2 = await fetchUs10yHistory(now);
    expect(res2.ok).toBe(true);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("shares cache between fetchJp10yHistory and fetchJp10y without double download", async () => {
    const mockFetch = makeFixtureFetch();
    vi.stubGlobal("fetch", mockFetch);

    const all = await fetchJp10yHistory();
    expect(all.ok).toBe(true);
    expect(mockFetch).toHaveBeenCalledTimes(2);

    const recent = await fetchJp10y();
    expect(recent.ok).toBe(true);
    if (all.ok && recent.ok) {
      expect(recent.data.length).toBeLessThanOrEqual(120);
      expect(recent.data[recent.data.length - 1]).toEqual(
        all.data[all.data.length - 1],
      );
    }
    // No additional network calls
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it("re-fetches failures after 121s while keeping successes cached", async () => {
    vi.useFakeTimers();
    const t0 = new Date("2026-12-05T00:00:00.000Z");
    vi.setSystemTime(t0);

    const baseFetch = makeFixtureFetch();
    let failFrb = true;
    let h10Calls = 0;
    let cftcCalls = 0;

    const mockFetch = vi.fn(async (input: string | URL | Request) => {
      const url =
        typeof input === "string"
          ? input
          : input instanceof URL
            ? input.href
            : input.url;
      if (url.includes("federalreserve.gov") && url.includes("rel=H10")) {
        h10Calls += 1;
        if (failFrb) {
          return new Response("upstream error", { status: 500 });
        }
      }
      if (url.includes("publicreporting.cftc.gov")) {
        cftcCalls += 1;
      }
      return baseFetch(input);
    });
    vi.stubGlobal("fetch", mockFetch);

    const first = await getMarketSnapshot();
    const firstById = Object.fromEntries(
      first.tiles.map((t) => [t.info.id, t]),
    );
    expect(firstById["usdjpy"].result.ok).toBe(false);
    expect(first.cot.ok).toBe(true);
    expect(h10Calls).toBe(1);
    expect(cftcCalls).toBe(1);

    // Advance 121 seconds: failure cache (120s) expired, success cache (86400s) still valid
    failFrb = false;
    vi.setSystemTime(new Date(t0.getTime() + 121 * 1000));

    const second = await getMarketSnapshot();
    const secondById = Object.fromEntries(
      second.tiles.map((t) => [t.info.id, t]),
    );
    expect(secondById["usdjpy"].result.ok).toBe(true);
    expect(second.cot.ok).toBe(true);
    expect(h10Calls).toBe(2);
    expect(cftcCalls).toBe(1);
  });

  it("contains no forbidden strings in bunseki market data source files", () => {
    const files = [
      "marketTypes.ts",
      "marketParsers.ts",
      "marketStats.ts",
      "cpAnxW.ts",
      "marketSources.ts",
    ];
    const forbidden = [
      "use client",
      "localStorage",
      "yahoo",
      "stooq",
      "alphavantage",
      "api_key",
      "apikey",
    ];

    for (const file of files) {
      const content = fs
        .readFileSync(path.join(SRC_DIR, file), "utf8")
        .toLowerCase();
      for (const word of forbidden) {
        expect(content).not.toContain(word.toLowerCase());
      }
    }
  });
});
