import { describe, expect, it } from "vitest";

import {
  changesOf,
  correlationMatrix,
  monthlyChangesOf,
  pValueForR,
  pearson,
  resampleToDates,
  resampleToMonthEnd,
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

  it("resamples daily observations to month-end values, omits missing months, and hand-checks monthly changes", () => {
    const daily = [
      { date: "2025-01-06", value: 98 },
      { date: "2025-01-31", value: 100 },
      { date: "2025-02-10", value: 105 },
      { date: "2025-02-28", value: 110 },
      // 2025-03 has no observations -> must be excluded (no carry forward)
      { date: "2025-04-15", value: 120 },
      { date: "2025-04-30", value: 121 },
      { date: "2025-05-30", value: 133.1 },
    ];

    const monthEnds = resampleToMonthEnd(daily);
    expect(monthEnds).toEqual([
      { date: "2025-01-01", value: 100 },
      { date: "2025-02-01", value: 110 },
      { date: "2025-04-01", value: 121 },
      { date: "2025-05-01", value: 133.1 },
    ]);

    const mChanges = monthlyChangesOf(monthEnds, "pct", 1);
    // 2025-02: (110/100 - 1)*100 = 10%
    // 2025-04: skipped because 2025-03 is missing
    // 2025-05: (133.1/121 - 1)*100 = 10%
    expect(mChanges).toHaveLength(2);
    expect(mChanges[0].date).toBe("2025-02-01");
    expect(mChanges[0].value).toBeCloseTo(10, 8);
    expect(mChanges[1].date).toBe("2025-05-01");
    expect(mChanges[1].value).toBeCloseTo(10, 8);
  });

  it("computes monthly basis correlations for monthly-daily/weekly/monthly pairs, returning null for n<10 and ~59 obs for 5y", () => {
    // 60 consecutive months (2021-11 .. 2026-10)
    const dailyLevels: { date: string; value: number }[] = [];
    const weeklyLevels: { date: string; value: number }[] = [];
    const monthlyA: { date: string; value: number }[] = [];
    const monthlyB: { date: string; value: number }[] = [];

    let curVal = 100;
    let curM1 = 100;
    let curM2 = 50;
    for (let idx = 0; idx < 60; idx++) {
      const totalMonth = 2021 * 12 + 10 + idx; // 0-based month: Nov 2021
      const y = Math.floor(totalMonth / 12);
      const m = (totalMonth % 12) + 1;
      const ym = `${y}-${String(m).padStart(2, "0")}`;
      const step = Math.sin(idx * 0.7) * 2 + 0.3;
      curVal = curVal * (1 + step / 100);
      curM1 = curM1 * (1 + (step * 1.1) / 100);
      curM2 = curM2 + step * 0.8;

      // Mid-month noise + true month-end observation
      dailyLevels.push({ date: `${ym}-10`, value: curVal * 0.95 });
      dailyLevels.push({ date: `${ym}-28`, value: curVal });
      weeklyLevels.push({ date: `${ym}-14`, value: curVal * 0.98 });
      weeklyLevels.push({ date: `${ym}-28`, value: curVal });
      monthlyA.push({ date: `${ym}-01`, value: curM1 });
      monthlyB.push({ date: `${ym}-01`, value: curM2 });
    }

    const mat5y = correlationMatrix([
      { id: "usdjpy", frequency: "daily", levels: dailyLevels, kind: "pct" },
      { id: "cpanxw", frequency: "weekly", levels: weeklyLevels, kind: "pct" },
      {
        id: "mansion-aichi",
        frequency: "monthly",
        levels: monthlyA,
        kind: "pct",
      },
      {
        id: "watcher-tokai",
        frequency: "monthly",
        levels: monthlyB,
        kind: "diff",
      },
    ]);

    // daily x monthly -> basis "monthly", n = 59
    expect(mat5y[0][2].basis).toBe("monthly");
    expect(mat5y[0][2].n).toBe(59);
    expect(mat5y[0][2].r).not.toBeNull();
    expect(mat5y[0][2].r!).toBeGreaterThan(0.99);

    // weekly x monthly -> basis "monthly", n = 59
    expect(mat5y[1][2].basis).toBe("monthly");
    expect(mat5y[1][2].n).toBe(59);
    expect(mat5y[1][2].r).not.toBeNull();

    // monthly x monthly -> basis "monthly", n = 59
    expect(mat5y[2][3].basis).toBe("monthly");
    expect(mat5y[2][3].n).toBe(59);
    expect(mat5y[2][3].r).not.toBeNull();
    expect(mat5y[2][3].r!).toBeGreaterThan(0.99);

    // Short window (< 10 monthly changes, e.g., 9 months = 8 changes) -> r is null
    const matShort = correlationMatrix([
      {
        id: "usdjpy",
        frequency: "daily",
        levels: dailyLevels.slice(-18),
        kind: "pct",
      },
      {
        id: "mansion-aichi",
        frequency: "monthly",
        levels: monthlyA.slice(-9),
        kind: "pct",
      },
    ]);
    expect(matShort[0][1].basis).toBe("monthly");
    expect(matShort[0][1].n).toBe(8);
    expect(matShort[0][1].r).toBeNull();
    expect(matShort[0][1].p).toBeNull();
  });
});
