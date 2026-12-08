import { describe, expect, it } from "vitest";
import astroFactsJson from "@/data/astroFacts.json";
import { solarTermsForYear } from "@/lib/kanshi";
import {
  ASTRO_FACT_RANGE,
  astroFactsForMonth,
  astroFactsForYear,
  isAstroFactYearCovered,
} from "@/lib/timing/astroFacts";

const DAY_MS = 86_400_000;

function diffDays(isoA: string, dateB: string): number {
  const a = Date.parse(isoA);
  const b = Date.parse(`${dateB}T12:00:00+09:00`);
  return Math.abs(a - b) / DAY_MS;
}

describe("astroFacts", () => {
  it("2026年の水星逆行開始が 2026-02-26 / 2026-06-29 / 2026-10-24 の±1日以内であること", () => {
    const mercury2026 = astroFactsJson.retrogrades.filter(
      (r) => r.bodyKey === "mercury" && r.startJst.startsWith("2026-"),
    );
    expect(mercury2026).toHaveLength(3);

    const expectedStarts = ["2026-02-26", "2026-06-29", "2026-10-24"];
    expectedStarts.forEach((expected, idx) => {
      expect(diffDays(mercury2026[idx].startJst, expected)).toBeLessThanOrEqual(
        1,
      );
    });
  });

  it("2026-03-03 に皆既月食があり東京から観測可能であること", () => {
    const eclipse = astroFactsJson.eclipses.find(
      (e) => e.kind === "lunar" && e.peakJst.startsWith("2026-03-03"),
    );
    expect(eclipse).toBeDefined();
    expect(eclipse?.type).toBe("total");
    expect(eclipse?.visibleFromTokyo).toBe(true);
  });

  it("2026-08-13 (JST) の皆既日食がグローバル皆既かつ東京では観測不可であること", () => {
    const eclipse = astroFactsJson.eclipses.find(
      (e) => e.kind === "solar" && e.peakJst.startsWith("2026-08-13"),
    );
    expect(eclipse).toBeDefined();
    expect(eclipse?.type).toBe("total");
    expect(eclipse?.visibleFromTokyo).toBe(false);
    if (eclipse && eclipse.kind === "solar") {
      expect(eclipse.tokyoType).toBeNull();
      expect(eclipse.tokyoPeakJst).toBeNull();
    }
  });

  it("太陽の入り（春分）が solarTermsForYear(2026) の春分の時刻と一致すること", () => {
    const vernal = solarTermsForYear(2026).find((t) => t.name === "春分");
    expect(vernal).toBeDefined();
    const expectedAtJst = `${vernal!.atJst.slice(0, 16)}+09:00`;

    const marchRows = astroFactsForMonth(2026, 3);
    const sunVernal = marchRows.find(
      (r) =>
        r.kind === "ingress" && r.tier === "sun" && r.title.includes("春分"),
    );
    expect(sunVernal).toBeDefined();
    expect(sunVernal?.atJst).toBe(expectedAtJst);
  });

  it("astroFactsForMonth(2026, 12) が空でなく全行の dateJst が 2026-12 で始まること", () => {
    const rows = astroFactsForMonth(2026, 12);
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      expect(row.dateJst.startsWith("2026-12")).toBe(true);
    }
    const ongoingRows = rows.filter((r) => r.title.includes("は逆行中"));
    for (const row of ongoingRows) {
      expect(row.dateJst).toBe("2026-12-01");
    }
  });

  it("対象範囲外の年・月は空配列を返すこと", () => {
    expect(ASTRO_FACT_RANGE).toEqual({ fromYear: 2025, toYear: 2030 });
    expect(isAstroFactYearCovered(2024)).toBe(false);
    expect(isAstroFactYearCovered(2025)).toBe(true);
    expect(isAstroFactYearCovered(2030)).toBe(true);
    expect(isAstroFactYearCovered(2031)).toBe(false);
    expect(astroFactsForYear(2024)).toEqual([]);
    expect(astroFactsForYear(2031)).toEqual([]);
    expect(astroFactsForMonth(2031, 1)).toEqual([]);
    expect(astroFactsForMonth(2026, 0)).toEqual([]);
    expect(astroFactsForMonth(2026, 13)).toEqual([]);
  });
});
