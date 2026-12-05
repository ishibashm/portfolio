import { describe, expect, it } from "vitest";

import { buildCalendarEvents } from "@/lib/bunseki/calendarEvents";
import {
  DATE_ALIGNMENT_NOTE,
  MONTHLY_EXCLUDED_NOTE,
  buildEventComparisons,
  compareByFlag,
  compareCorrections,
  isEventComparisonEligible,
} from "@/lib/bunseki/eventComparison";

describe("eventComparison", () => {
  it("computes mean, median, upRatio, Welch t/p, and deterministic permP", () => {
    const changes = [
      { date: "2026-01-01", value: 2 },
      { date: "2026-01-02", value: 3 },
      { date: "2026-01-03", value: 4 },
      { date: "2026-01-04", value: 5 },
      { date: "2026-01-05", value: 6 },
      { date: "2026-01-06", value: -2 },
      { date: "2026-01-07", value: -1 },
      { date: "2026-01-08", value: 0 },
      { date: "2026-01-09", value: 1 },
      { date: "2026-01-10", value: -3 },
    ];
    const flag = (d: string) => d <= "2026-01-05";

    const r1 = compareByFlag(changes, flag, { permutations: 500, seed: 42 });
    const r2 = compareByFlag(changes, flag, { permutations: 500, seed: 42 });

    expect(r1.inGroup).toEqual({ n: 5, mean: 4, median: 4, upRatio: 1 });
    expect(r1.outGroup).toEqual({
      n: 5,
      mean: -1,
      median: -1,
      upRatio: 0.2,
    });
    expect(r1.diffMean).toBe(5);
    expect(r1.welchT).not.toBeNull();
    expect(r1.welchP).not.toBeNull();
    expect(r1.welchP!).toBeLessThan(0.05);
    expect(r1.permP).toBe(r2.permP);
    expect(r1.permP!).toBeLessThan(0.05);
  });

  it("returns null test statistics when either group has n < 5", () => {
    const changes = [
      { date: "2026-01-01", value: 1 },
      { date: "2026-01-02", value: 2 },
      { date: "2026-01-03", value: 3 },
      { date: "2026-01-04", value: -1 },
      { date: "2026-01-05", value: -2 },
      { date: "2026-01-06", value: -3 },
      { date: "2026-01-07", value: -4 },
      { date: "2026-01-08", value: -5 },
    ];
    const r = compareByFlag(changes, (d) => d <= "2026-01-03");
    expect(r.inGroup.n).toBe(3);
    expect(r.outGroup.n).toBe(5);
    expect(r.welchT).toBeNull();
    expect(r.welchP).toBeNull();
    expect(r.permP).toBeNull();
  });

  it("builds event comparisons with FDR (Benjamini-Hochberg) and marks rain unavailable without weather", () => {
    const calendar = buildCalendarEvents("2026-01-01", "2026-03-31");
    const levels = calendar.map((c, i) => ({
      date: c.date,
      value: 150 + Math.sin(i * 0.3) * 2,
    }));

    const res = buildEventComparisons({
      usdjpy: levels,
      us10y: levels.map((l) => ({
        date: l.date,
        value: 4 + (l.value - 150) * 0.1,
      })),
      jp10y: levels.map((l) => ({
        date: l.date,
        value: 1 + (l.value - 150) * 0.05,
      })),
      calendar,
      weather: null,
      permutations: 100,
    });

    const rainRow = res.rows.find((r) => r.event.id === "rain");
    expect(rainRow?.available).toBe(false);
    expect(res.testsCount).toBeGreaterThan(0);
    expect(res.fdrQ).toBe(0.05);
    expect(res.fdrSignificantCount).toBeGreaterThanOrEqual(0);
    expect(res.fdrSignificantCount).toBeLessThanOrEqual(res.testsCount);

    const compared = compareCorrections(res);
    expect(compared).toHaveLength(res.testsCount);
    const fdrCount = compared.filter((c) => c.fdr).length;
    const bonfCount = compared.filter((c) => c.bonferroni).length;
    expect(fdrCount).toBe(res.fdrSignificantCount);
    expect(fdrCount).toBeGreaterThanOrEqual(bonfCount);

    expect(DATE_ALIGNMENT_NOTE).toContain("ニューヨーク");
    expect(DATE_ALIGNMENT_NOTE).toContain("月次");
    expect(MONTHLY_EXCLUDED_NOTE).toContain("月次");
    expect(isEventComparisonEligible("daily")).toBe(true);
    expect(isEventComparisonEligible("weekly")).toBe(false);
    expect(isEventComparisonEligible("monthly")).toBe(false);
  });
});
