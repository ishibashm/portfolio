import { describe, expect, it } from "vitest";

import {
  daysUntil,
  percentileOf,
  rollingChangeStats,
} from "@/lib/bunseki/decisionStats";

describe("decisionStats", () => {
  it("computes daysUntil across year boundaries, leap years, and negative offsets", () => {
    expect(daysUntil("2026-12-05", "2026-12-05")).toBe(0);
    expect(daysUntil("2026-12-05", "2027-02-16")).toBe(73);
    expect(daysUntil("2027-02-16", "2027-03-15")).toBe(27);
    expect(daysUntil("2027-03-16", "2027-03-15")).toBe(-1);

    // Non-leap year (2027) vs leap year (2028)
    expect(daysUntil("2027-02-28", "2027-03-01")).toBe(1);
    expect(daysUntil("2028-02-28", "2028-03-01")).toBe(2);
    expect(daysUntil("2028-02-29", "2028-03-01")).toBe(1);
    expect(daysUntil("2028-01-01", "2029-01-01")).toBe(366);
    expect(daysUntil("2026-01-01", "2027-01-01")).toBe(365);
  });

  it("computes percentileOf with mid-rank for ties and returns null when n < 10", () => {
    expect(percentileOf(5, [1, 2, 3, 4, 5, 6, 7, 8, 9])).toBeNull();
    expect(
      percentileOf(Number.NaN, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]),
    ).toBeNull();

    const sample10 = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
    // value = 50 -> 4 below, 1 equal => (4 + 0.5)/10 * 100 = 45
    expect(percentileOf(50, sample10)).toEqual({ percentile: 45, n: 10 });
    // value = 100 -> 9 below, 1 equal => 95
    expect(percentileOf(100, sample10)).toEqual({ percentile: 95, n: 10 });
    // value = 10 -> 0 below, 1 equal => 5
    expect(percentileOf(10, sample10)).toEqual({ percentile: 5, n: 10 });

    // All tied -> mid-rank 50%
    const allSame = Array.from({ length: 12 }, () => 42);
    expect(percentileOf(42, allSame)).toEqual({ percentile: 50, n: 12 });

    // Partial ties: [1, 2, 5, 5, 5, 5, 6, 7, 8, 9] -> below=2, equal=4 => (2+2)/10*100 = 40
    expect(percentileOf(5, [1, 2, 5, 5, 5, 5, 6, 7, 8, 9])).toEqual({
      percentile: 40,
      n: 10,
    });
  });

  it("computes rollingChangeStats for pct and diff and ranks magnitude against past rolling windows", () => {
    // Build 50 daily points: gentle drift (+0.1/day) then a sharp jump at the end
    const startMs = Date.UTC(2026, 0, 1);
    const levels = Array.from({ length: 50 }, (_, i) => {
      const dt = new Date(startMs + i * 86_400_000);
      const iso = dt.toISOString().slice(0, 10);
      const val = i === 49 ? 150 : 100 + i * 0.1;
      return { date: iso, value: val };
    });

    const pctStats = rollingChangeStats(levels, 20, "pct");
    expect(pctStats).not.toBeNull();
    expect(pctStats!.n).toBe(30); // 50 - 20
    expect(pctStats!.latestAbsChange).toBeGreaterThan(40);
    // Largest of 30 windows -> absPercentile = 29.5/30*100 = 98.33, topPercent ≈ 1.67
    expect(pctStats!.topPercent).toBeLessThan(5);

    const diffStats = rollingChangeStats(levels, 20, "diff");
    expect(diffStats).not.toBeNull();
    expect(diffStats!.n).toBe(30);
    expect(diffStats!.latestChange).toBeCloseTo(150 - (100 + 29 * 0.1), 6);
    expect(diffStats!.topPercent).toBeLessThan(5);

    // Too few observations (< windowObs + 10) -> null
    expect(rollingChangeStats(levels.slice(0, 29), 20, "pct")).toBeNull();
  });
});
