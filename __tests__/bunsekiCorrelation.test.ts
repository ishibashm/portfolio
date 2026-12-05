import { describe, expect, it } from "vitest";

import {
  changesOf,
  correlationMatrix,
  pValueForR,
  pearson,
  resampleToDates,
  studentTTwoSidedP,
} from "@/lib/bunseki/correlation";

describe("correlation", () => {
  it("computes changesOf for pct, diff, and level", () => {
    const pts = [
      { date: "2026-01-01", value: 100 },
      { date: "2026-01-02", value: 110 },
      { date: "2026-01-03", value: 104.5 },
    ];
    const pct = changesOf(pts, "pct");
    expect(pct).toHaveLength(2);
    expect(pct[0].value).toBeCloseTo(10, 6);
    expect(pct[1].value).toBeCloseTo(-5, 6);

    const diffBp = changesOf(
      [
        { date: "2026-01-01", value: 1.0 },
        { date: "2026-01-02", value: 1.05 },
      ],
      "diff",
      100,
    );
    expect(diffBp[0].value).toBeCloseTo(5, 6);

    const level = changesOf(pts, "level");
    expect(level).toEqual(pts);
  });

  it("computes pearson r and Student t p-values matching known reference values", () => {
    expect(pearson([1, 2, 3, 4], [2, 4, 6, 8])).toBeCloseTo(1, 10);
    expect(pearson([1, 2, 3, 4], [8, 6, 4, 2])).toBeCloseTo(-1, 10);
    expect(pearson([1, 1, 1], [1, 2, 3])).toBeNull();

    // Known reference: r = 0.5, n = 20 => df = 18, t = 2.44949, two-sided p ≈ 0.02478
    const p = pValueForR(0.5, 20);
    expect(p).not.toBeNull();
    expect(p!).toBeCloseTo(0.0248, 3);

    // Known reference: t = 2.22814, df = 10 => two-sided p ≈ 0.05
    const pt = studentTTwoSidedP(2.22814, 10);
    expect(pt).not.toBeNull();
    expect(pt!).toBeCloseTo(0.05, 3);

    expect(pValueForR(0.5, 2)).toBeNull();
  });

  it("resamples daily series to weekly dates and computes daily/weekly correlationMatrix", () => {
    const dailyA: { date: string; value: number }[] = [];
    const dailyB: { date: string; value: number }[] = [];
    const weekly: { date: string; value: number }[] = [];

    const startMs = Date.UTC(2026, 0, 1);
    for (let i = 0; i < 120; i++) {
      const dt = new Date(startMs + i * 86_400_000);
      const iso = dt.toISOString().slice(0, 10);
      const valA = 100 + i * 0.5 + Math.sin(i * 0.4) * 3;
      const valB = 2 + i * 0.01 + Math.sin(i * 0.4) * 0.2;
      dailyA.push({ date: iso, value: valA });
      dailyB.push({ date: iso, value: valB });
      if (i % 7 === 0) {
        weekly.push({ date: iso, value: 50 + Math.sin(i * 0.4) * 10 });
      }
    }

    const resampled = resampleToDates(
      dailyA,
      weekly.map((w) => w.date),
    );
    expect(resampled).toHaveLength(weekly.length);

    const mat = correlationMatrix([
      { id: "a", frequency: "daily", levels: dailyA, kind: "pct" },
      { id: "b", frequency: "daily", levels: dailyB, kind: "diff", scale: 100 },
      { id: "w", frequency: "weekly", levels: weekly, kind: "diff" },
    ]);

    expect(mat[0][0].r).toBe(1);
    expect(mat[0][1].basis).toBe("daily");
    expect(mat[0][1].n).toBeGreaterThan(100);
    expect(mat[0][1].r).not.toBeNull();
    expect(mat[0][1].r!).toBeGreaterThan(0.9);
    expect(mat[0][1].significant).toBe(true);

    expect(mat[0][2].basis).toBe("weekly");
    expect(mat[0][2].n).toBeGreaterThanOrEqual(10);
    expect(mat[0][2].r).not.toBeNull();
  });
});
