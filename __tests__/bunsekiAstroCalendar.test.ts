import { describe, expect, it } from "vitest";
import {
  ASTRO_COVERAGE_NOTE,
  computeMercuryRetrogradePeriods,
  eclipseDays,
  mercuryRetrogradePeriods,
  moonPhaseDays,
} from "@/lib/bunseki/astroCalendar";

function diffDays(a: string, b: string): number {
  const ta = new Date(`${a}T00:00:00+09:00`).getTime();
  const tb = new Date(`${b}T00:00:00+09:00`).getTime();
  return Math.round((ta - tb) / (24 * 60 * 60 * 1000));
}

describe("astroCalendar", () => {
  it("computes 12-13 new moons and full moons per year and accurate Dec 2026 full moon", () => {
    const { newMoon, fullMoon } = moonPhaseDays("2026-01-01", "2026-12-31");
    expect(newMoon.size).toBeGreaterThanOrEqual(12);
    expect(newMoon.size).toBeLessThanOrEqual(13);
    expect(fullMoon.size).toBeGreaterThanOrEqual(12);
    expect(fullMoon.size).toBeLessThanOrEqual(13);

    // 2026-12 full moon (Cold Moon): 2026-12-24 JST
    const decFull = [...fullMoon].filter((d) => d.startsWith("2026-12-"));
    expect(decFull).toHaveLength(1);
    expect(Math.abs(diffDays(decFull[0], "2026-12-24"))).toBeLessThanOrEqual(1);
  });

  it("同じ期間の 2 回目は控えから返し、返り値を書き換えても控えは変わらない", () => {
    const first = moonPhaseDays("2026-03-01", "2026-08-31");
    const want = {
      newMoon: [...first.newMoon],
      fullMoon: [...first.fullMoon],
    };
    first.newMoon.clear();
    first.fullMoon.add("2026-03-01");
    const second = moonPhaseDays("2026-03-01", "2026-08-31");
    expect([...second.newMoon]).toEqual(want.newMoon);
    expect([...second.fullMoon]).toEqual(want.fullMoon);
  });

  it("finds Mercury retrograde starting around 2026-02-26", () => {
    const periods = mercuryRetrogradePeriods("2026-01-01", "2026-12-31");
    expect(periods.length).toBe(3);
    expect(
      Math.abs(diffDays(periods[0].start, "2026-02-26")),
    ).toBeLessThanOrEqual(1);
  });

  it("matches runtime Mercury retrograde calculation with JSON within ±1 day for 2025-2026", () => {
    const fromJson = mercuryRetrogradePeriods("2025-01-01", "2026-12-31");
    const fromRuntime = computeMercuryRetrogradePeriods(
      "2025-01-01",
      "2026-12-31",
    );
    expect(fromRuntime.length).toBe(fromJson.length);
    for (let i = 0; i < fromJson.length; i++) {
      expect(
        Math.abs(diffDays(fromRuntime[i].start, fromJson[i].start)),
      ).toBeLessThanOrEqual(1);
      expect(
        Math.abs(diffDays(fromRuntime[i].end, fromJson[i].end)),
      ).toBeLessThanOrEqual(1);
    }
  });

  it("computes Mercury retrograde before 2025 via runtime fallback", () => {
    const periods = mercuryRetrogradePeriods("2023-01-01", "2024-12-31");
    expect(periods.length).toBeGreaterThanOrEqual(6);
    expect(periods.every((p) => p.start < p.end)).toBe(true);
  });

  it("returns eclipses from JSON in 2025-2030 and empty outside range", () => {
    const inRange = eclipseDays("2026-01-01", "2026-12-31");
    expect(inRange.length).toBeGreaterThan(0);
    expect(inRange.some((e) => e.label === "皆既月食")).toBe(true);

    const outRange = eclipseDays("2020-01-01", "2024-12-31");
    expect(outRange).toEqual([]);
  });

  it("exports ASTRO_COVERAGE_NOTE mentioning astronomy-engine and 2025-2030 eclipses", () => {
    expect(ASTRO_COVERAGE_NOTE).toContain("astronomy-engine");
    expect(ASTRO_COVERAGE_NOTE).toContain("2025〜2030");
  });
});
