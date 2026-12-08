import fs from "node:fs";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  buildCpiHeadlineData,
  fetchCpiHeadline,
  parseCpiHeadlineCsv,
  poolCpiYoy,
  SOURCE_INFO as HEADLINE_SOURCE_INFO,
} from "@/lib/bunseki/cpiHeadline";
import {
  CPI_2020_BASE_URL,
  CPI_2025_BASE_URL,
  fetchCpiItems,
  SOURCE_INFO as ITEMS_SOURCE_INFO,
} from "@/lib/bunseki/cpiItems";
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

describe("cpiHeadline", () => {
  it("parses 総合(0001) and 民営家賃(0047), ignores 総合(0201) and other rent codes, and skips missing values", () => {
    const miniCsv = [
      "類・品目,総合,民営家賃,民営家賃,総合,民営家賃",
      "Group/Item,All items,Private house rent,Private house rent(item),All items(dup),Private house rent(dup)",
      "類・品目符号(Group/Item code),0001,0047,3000,0201,0230",
      "202501,100.0,101.2,999.0,888.0,777.0",
      "202502,-,101.5,999.0,888.0,777.0",
      "202503,100.4,***,999.0,888.0,777.0",
      "202504,100.8,…,999.0,888.0,777.0",
      "202505,101.1,,999.0,888.0,777.0",
      "202506,101.5,102.0,999.0,888.0,777.0",
    ].join("\n");

    const parsed = parseCpiHeadlineCsv(miniCsv, 2025);
    expect(parsed.headline).toEqual([
      { date: "2025-01-01", value: 100.0 },
      { date: "2025-03-01", value: 100.4 },
      { date: "2025-04-01", value: 100.8 },
      { date: "2025-05-01", value: 101.1 },
      { date: "2025-06-01", value: 101.5 },
    ]);
    expect(parsed.rent).toEqual([
      { date: "2025-01-01", value: 101.2 },
      { date: "2025-02-01", value: 101.5 },
      { date: "2025-06-01", value: 102.0 },
    ]);
  });

  it("does not fall back to 総合(0201) when 0001 is absent", () => {
    const csvOnly0201 = [
      "類・品目,総合,民営家賃",
      "類・品目符号(Group/Item code),0201,0047",
      "202501,888.0,101.2",
      "202502,889.0,101.4",
    ].join("\n");

    const parsed = parseCpiHeadlineCsv(csvOnly0201, 2025);
    expect(parsed.headline).toEqual([]);
    expect(parsed.rent).toEqual([
      { date: "2025-01-01", value: 101.2 },
      { date: "2025-02-01", value: 101.4 },
    ]);
  });

  it("throws when the header row is missing", () => {
    expect(() => parseCpiHeadlineCsv("foo,bar\n202501,100", 2025)).toThrow();
  });

  it("pools 2020 and 2025 YoY series without linking base indices and prefers 2025 base on overlapping dates", () => {
    const yoy2020 = [
      { date: "2025-12-01", value: 2.8 },
      { date: "2026-01-01", value: 2.5 },
      { date: "2026-02-01", value: 2.6 },
    ];
    const yoy2025 = [
      { date: "2026-01-01", value: 2.1 },
      { date: "2026-02-01", value: 2.2 },
      { date: "2026-03-01", value: 2.4 },
    ];

    const pooled = poolCpiYoy(yoy2020, yoy2025);
    expect(pooled).toEqual([
      { date: "2025-12-01", value: 2.8, baseYear: 2020 },
      { date: "2026-01-01", value: 2.1, baseYear: 2025 },
      { date: "2026-02-01", value: 2.2, baseYear: 2025 },
      { date: "2026-03-01", value: 2.4, baseYear: 2025 },
    ]);
  });

  it("fetches CPI headline from fixtures, matches 2026-10 YoY, and shares raw CSV cache with fetchCpiItems", async () => {
    const csv20 = readFixture("cpi-2020-sample.csv");
    const csv25 = readFixture("cpi-2025-sample.csv");

    const mockFetch = vi.fn(async (input: string | URL | Request) => {
      const url =
        typeof input === "string"
          ? input
          : input instanceof URL
            ? input.href
            : input.url;
      if (url === CPI_2020_BASE_URL) {
        return new Response(new Uint8Array(csv20), { status: 200 });
      }
      if (url === CPI_2025_BASE_URL) {
        return new Response(new Uint8Array(csv25), { status: 200 });
      }
      return new Response("not found", { status: 404 });
    });
    vi.stubGlobal("fetch", mockFetch);

    const fixedNow = () => Date.parse("2026-12-05T03:00:00.000Z");

    // Run both concurrently to verify shared in-flight / cached raw CSV fetch
    const [itemsRes, headlineRes] = await Promise.all([
      fetchCpiItems(fixedNow),
      fetchCpiHeadline(fixedNow),
    ]);

    expect(itemsRes.ok).toBe(true);
    expect(headlineRes.ok).toBe(true);
    expect(mockFetch).toHaveBeenCalledTimes(2);

    if (!headlineRes.ok) return;
    expect(headlineRes.data.source).toEqual(ITEMS_SOURCE_INFO);
    expect(headlineRes.data.source).toEqual(HEADLINE_SOURCE_INFO);
    expect(headlineRes.data.headline.base2020.n).toBe(82);
    expect(headlineRes.data.headline.base2025.n).toBe(22);

    // 2025 base YoY must start at 2026-01 (no linking across bases)
    expect(headlineRes.data.headline.base2025.yoy[0].date).toBe("2026-01-01");
    expect(headlineRes.data.headline.base2020.yoy[0].date).toBe("2021-01-01");

    // 2026-10 headline is 103.052, 2025-10 headline is 100.708
    const expectedOctYoy = ((103.052 - 100.708) / 100.708) * 100;
    expect(headlineRes.data.latestYoy).not.toBeNull();
    expect(headlineRes.data.latestYoy?.date).toBe("2026-10-01");
    expect(headlineRes.data.latestYoy?.baseYear).toBe(2025);
    expect(headlineRes.data.latestYoy?.valuePct).toBeCloseTo(expectedOctYoy, 5);

    // 2026-01 in yoyPooled must prefer 2025 base
    const jan2026 = headlineRes.data.yoyPooled.find(
      (p) => p.date === "2026-01-01",
    );
    expect(jan2026?.baseYear).toBe(2025);

    // Subsequent call hits cache with zero extra fetches
    const headlineRes2 = await fetchCpiHeadline(fixedNow);
    expect(headlineRes2.ok).toBe(true);
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it("returns ok:false with 取得できませんでした on fetch failure or invalid CSV", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("server error", { status: 500 })),
    );
    expect(await fetchCpiHeadline()).toEqual({
      ok: false,
      reason: "取得できませんでした",
    });

    __resetMarketCacheForTests();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("not,a,valid,csv", { status: 200 })),
    );
    expect(await fetchCpiHeadline()).toEqual({
      ok: false,
      reason: "取得できませんでした",
    });
  });

  it("handles rent-only or headline-only datasets in buildCpiHeadlineData and throws when both are empty", () => {
    const data = buildCpiHeadlineData(
      { headline: [], rent: [{ date: "2020-01-01", value: 100 }] },
      null,
      "2026-12-05T00:00:00.000Z",
    );
    expect(data.headline.base2020.n).toBe(0);
    expect(data.rent.base2020.n).toBe(1);
    expect(data.latestYoy).toBeNull();

    expect(() =>
      buildCpiHeadlineData(null, null, "2026-12-05T00:00:00.000Z"),
    ).toThrow();
  });
});
