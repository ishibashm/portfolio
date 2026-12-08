import fs from "node:fs";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  CPI_2020_BASE_URL,
  CPI_2025_BASE_URL,
  INSUFFICIENT_SAMPLE_LABEL,
  SOURCE_INFO,
  computeCalendarMonthMomTendency,
  fetchCpiItems,
} from "@/lib/bunseki/cpiItems";
import { UNUSED_DECISION_SOURCES } from "@/lib/bunseki/decisionSources";
import { __resetMarketCacheForTests } from "@/lib/bunseki/marketSources";

const FIXTURES_DIR = path.join(__dirname, "fixtures", "bunseki");
const SRC_DIR = path.join(__dirname, "..", "src", "lib", "bunseki");

function readFixture(name: string): Buffer {
  return fs.readFileSync(path.join(FIXTURES_DIR, name));
}

beforeEach(() => {
  __resetMarketCacheForTests();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("cpiItems", () => {
  it("decodes cp932 CSVs, keeps 2020 and 2025 bases unlinked, and matches expected values", async () => {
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
    const res = await fetchCpiItems(fixedNow);
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.data.from).toBe("2020-01-01");
    expect(res.data.to).toBe("2026-10-01");
    expect(res.data.fetchedAt).toBe("2026-12-05T03:00:00.000Z");
    expect(res.data.items).toHaveLength(4);

    const byId = Object.fromEntries(res.data.items.map((it) => [it.id, it]));

    // 自動車
    const auto = byId["automobiles"];
    expect(auto.name).toBe("自動車");
    expect(auto.base2020.n).toBe(82);
    expect(auto.base2025.n).toBe(22);

    // 2系列は連結されていないこと：2025年基準の初月(2025-01)には前月比がなく、前年同月比は2026-01から始まる
    expect(auto.base2025.mom[0].date).toBe("2025-02-01");
    expect(auto.base2025.yoy[0].date).toBe("2026-01-01");
    expect(auto.base2020.yoy[0].date).toBe("2021-01-01");

    expect(auto.yoyDistribution.latestDate).toBe("2026-10-01");
    expect(auto.yoyDistribution.latestBaseYear).toBe(2025);
    expect(auto.yoyDistribution.latestYoyPct).toBeCloseTo(1.095988, 4);
    expect(auto.yoyDistribution.sampleCount).toBe(70);
    expect(auto.yoyDistribution.percentile).toBeCloseTo(25.0, 3);

    expect(auto.lowestMomMonthStatus).toBe("ok");
    expect(auto.lowestMomMonth?.month).toBe(4);
    expect(auto.lowestMomMonth?.n).toBe(7);
    expect(auto.lowestMomMonth?.meanMomPct).toBeCloseTo(-0.052839, 4);

    // 家庭用耐久財
    const durables = byId["household-durables"];
    expect(durables.yoyDistribution.latestYoyPct).toBeCloseTo(4.680784, 4);
    expect(durables.lowestMomMonth?.month).toBe(12);
    expect(durables.lowestMomMonth?.meanMomPct).toBeCloseTo(-1.90571, 4);

    // 家具・家事用品
    const furniture = byId["furniture"];
    expect(furniture.yoyDistribution.latestYoyPct).toBeCloseTo(5.961355, 4);
    expect(furniture.lowestMomMonth?.month).toBe(12);

    // 教養娯楽用耐久財
    const rec = byId["recreational-durables"];
    expect(rec.yoyDistribution.latestYoyPct).toBeCloseTo(8.214492, 4);
    expect(rec.yoyDistribution.percentile).toBeCloseTo(99.2857, 3);
    expect(rec.lowestMomMonth?.month).toBe(1);

    // 2nd call hits cache without extra fetches
    const res2 = await fetchCpiItems(fixedNow);
    expect(res2.ok).toBe(true);
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it("marks calendar months with n < 3 as 件数不足", () => {
    const mom2020 = [
      { date: "2020-02-01", value: 0.5 },
      { date: "2021-02-01", value: -0.2 },
      { date: "2022-02-01", value: 0.3 },
      { date: "2020-03-01", value: 0.1 },
      { date: "2021-03-01", value: -0.4 },
    ];
    const result = computeCalendarMonthMomTendency(mom2020, []);

    const feb = result.calendarMonths.find((m) => m.month === 2)!;
    expect(feb.n).toBe(3);
    expect(feb.status).toBe("ok");
    expect(feb.reason).toBeNull();
    expect(feb.meanMomPct).toBeCloseTo(0.2, 5);

    const mar = result.calendarMonths.find((m) => m.month === 3)!;
    expect(mar.n).toBe(2);
    expect(mar.status).toBe("insufficient");
    expect(mar.reason).toBe(INSUFFICIENT_SAMPLE_LABEL);
    expect(mar.meanMomPct).toBeNull();

    expect(result.lowestMomMonth).toBeNull();
    expect(result.lowestMomMonthStatus).toBe("insufficient");
    expect(result.lowestMomMonthReason).toBe(INSUFFICIENT_SAMPLE_LABEL);
  });

  it("returns ok:false on HTTP failure or malformed CSV", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("error", { status: 500 })),
    );
    expect(await fetchCpiItems()).toEqual({
      ok: false,
      reason: "取得できませんでした",
    });

    __resetMarketCacheForTests();
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () => new Response("invalid,csv,without,header", { status: 200 }),
      ),
    );
    expect(await fetchCpiItems()).toEqual({
      ok: false,
      reason: "取得できませんでした",
    });
  });

  it("has https SOURCE_INFO URLs and valid UNUSED_DECISION_SOURCES entries", () => {
    expect(SOURCE_INFO.url.startsWith("https://")).toBe(true);
    expect(SOURCE_INFO.termsUrl).toBe("https://www.stat.go.jp/info/riyou.html");
    expect(SOURCE_INFO.termsLabel).toContain("PDL1.0");

    expect(UNUSED_DECISION_SOURCES.length).toBeGreaterThanOrEqual(7);
    for (const item of UNUSED_DECISION_SOURCES) {
      expect(item.url.startsWith("https://")).toBe(true);
      expect(item.name.length).toBeGreaterThan(0);
      expect(item.reason.length).toBeGreaterThan(0);
    }
    const joined = UNUSED_DECISION_SOURCES.map((x) => x.name).join(" ");
    for (const required of [
      "フラット35",
      "貸出約定平均金利",
      "有効求人倍率",
      "毎月勤労統計",
      "法人企業統計",
      "不動産情報ライブラリAPI",
      "e-Stat API",
    ]) {
      expect(joined).toContain(required);
    }
  });

  it("contains no forbidden directives or predictive wording in new decision data modules", () => {
    const files = [
      "zipRead.ts",
      "xlsxMini.ts",
      "decisionSources.ts",
      "mlitHousing.ts",
      "landPrice.ts",
      "cabinetWatcher.ts",
      "cpiItems.ts",
    ];
    const forbidden = [
      "use client",
      "localStorage",
      "api_key",
      "apikey",
      "上がる",
      "下がる",
      "予測",
    ];
    for (const file of files) {
      const content = fs.readFileSync(path.join(SRC_DIR, file), "utf8");
      const lower = content.toLowerCase();
      for (const word of forbidden) {
        expect(lower, `${file} must not contain "${word}"`).not.toContain(
          word.toLowerCase(),
        );
      }
    }
  });
});
