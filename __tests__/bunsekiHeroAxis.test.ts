import { describe, expect, it } from "vitest";

import {
  axisTicks,
  buildAxis,
  effectiveRangeForTf,
  HERO_TODAY_FRAC,
  rangeAutoExpandNote,
} from "@/lib/bunseki/hero";

describe("bunseki hero axis", () => {
  const today = "2026-12-05";

  it("builds 3m, 1y, 5y axes with piecewise-linear dateToFrac fixing today at 0.72", () => {
    const a3m = buildAxis({ todayJst: today, range: "3m" });
    expect(a3m.pastDays).toBe(92);
    expect(a3m.futureDays).toBe(45);
    expect(a3m.totalDays).toBe(137);
    expect(a3m.from).toBe("2026-09-04");
    expect(a3m.today).toBe(today);
    expect(a3m.to).toBe("2027-01-19");
    expect(a3m.todayFrac).toBeCloseTo(HERO_TODAY_FRAC, 10);
    expect(a3m.dateToFrac(today)).toBeCloseTo(0.72, 10);
    // Past midpoint maps to 0.36; future midpoint (~22.5d) maps to ~0.86
    expect(a3m.dateToFrac("2026-10-20")).toBeCloseTo((46 / 92) * 0.72, 10);
    expect(a3m.dateToFrac("2026-12-20")).toBeCloseTo(
      0.72 + (15 / 45) * 0.28,
      10,
    );

    const a1y = buildAxis({ todayJst: today, range: "1y" });
    expect(a1y.pastDays).toBe(366);
    expect(a1y.futureDays).toBe(60);
    expect(a1y.totalDays).toBe(426);
    expect(a1y.from).toBe("2025-12-04");
    expect(a1y.to).toBe("2027-02-03");
    expect(a1y.todayFrac).toBeCloseTo(HERO_TODAY_FRAC, 10);
    expect(a1y.dateToFrac("2027-01-04")).toBeCloseTo(
      0.72 + (30 / 60) * 0.28,
      10,
    );

    const a5y = buildAxis({ todayJst: today, range: "5y" });
    expect(a5y.pastDays).toBe(1827);
    expect(a5y.futureDays).toBe(60);
    expect(a5y.totalDays).toBe(1887);
    expect(a5y.from).toBe("2021-12-04");
    expect(a5y.to).toBe("2027-02-03");
    expect(a5y.todayFrac).toBeCloseTo(HERO_TODAY_FRAC, 10);
    expect(a5y.dateToFrac("2027-01-04")).toBeCloseTo(
      0.72 + (30 / 60) * 0.28,
      10,
    );
  });

  it("clamps out-of-range dates to [0, 1] and maps boundaries cleanly", () => {
    const axis = buildAxis({ todayJst: today, range: "3m" });
    expect(axis.dateToFrac("2020-01-01")).toBe(0);
    expect(axis.dateToFrac(axis.from)).toBe(0);
    expect(axis.dateToFrac(axis.today)).toBe(axis.todayFrac);
    expect(axis.dateToFrac(axis.to)).toBe(1);
    expect(axis.dateToFrac("2030-01-01")).toBe(1);
  });

  it("gives the exact same frac for the same date across different rows", () => {
    const axis = buildAxis({ todayJst: today, range: "1y" });
    const rowADates = ["2026-01-15", "2026-06-01", "2026-12-05", "2027-01-10"];
    const rowBDates = ["2026-01-15", "2026-06-01", "2026-12-05", "2027-01-10"];

    for (let i = 0; i < rowADates.length; i++) {
      expect(axis.dateToFrac(rowADates[i])).toBe(axis.dateToFrac(rowBDates[i]));
    }
  });

  it("generates month-start ticks for 3m/1y and year-start ticks for 5y", () => {
    const ticks3m = axisTicks(buildAxis({ todayJst: today, range: "3m" }));
    expect(ticks3m.map((t) => t.date)).toEqual([
      "2026-10-01",
      "2026-11-01",
      "2026-12-01",
      "2027-01-01",
    ]);
    expect(ticks3m.map((t) => t.label)).toEqual([
      "10月",
      "11月",
      "12月",
      "2027/1",
    ]);
    for (const t of ticks3m) {
      expect(t.frac).toBeGreaterThanOrEqual(0);
      expect(t.frac).toBeLessThanOrEqual(1);
    }

    const ticks1y = axisTicks(buildAxis({ todayJst: today, range: "1y" }));
    expect(ticks1y[0].date).toBe("2026-01-01");
    expect(ticks1y[0].label).toBe("2026/1");
    expect(ticks1y[ticks1y.length - 1].date).toBe("2027-02-01");
    expect(ticks1y.length).toBe(14);

    const ticks5y = axisTicks(buildAxis({ todayJst: today, range: "5y" }));
    expect(ticks5y.map((t) => t.date)).toEqual([
      "2022-01-01",
      "2023-01-01",
      "2024-01-01",
      "2025-01-01",
      "2026-01-01",
      "2027-01-01",
    ]);
    expect(ticks5y.map((t) => t.label)).toEqual([
      "2022",
      "2023",
      "2024",
      "2025",
      "2026",
      "2027",
    ]);
  });

  it("adapts range, future span, and ticks for w, m, and y timeframes while keeping today at 0.72", () => {
    // Weekly: keeps 3m past, ~60d future, month-start ticks without week numbers
    const aw = buildAxis({ todayJst: today, range: "3m", tf: "w" });
    expect(aw.tf).toBe("w");
    expect(aw.range).toBe("3m");
    expect(aw.selectedRange).toBe("3m");
    expect(aw.futureDays).toBe(60);
    expect(aw.to).toBe("2027-02-03");
    expect(aw.dateToFrac(today)).toBeCloseTo(HERO_TODAY_FRAC, 10);
    expect(rangeAutoExpandNote("3m", "w")).toBeUndefined();
    const ticksW = axisTicks(aw);
    expect(ticksW.map((t) => t.date)).toEqual([
      "2026-10-01",
      "2026-11-01",
      "2026-12-01",
      "2027-01-01",
      "2027-02-01",
    ]);
    for (const t of ticksW) {
      expect(t.label).not.toMatch(/週|W\d/i);
    }

    // Monthly: auto-expands 3m -> 5y, future is 6 months, ticks are Jan & Jul
    expect(effectiveRangeForTf("3m", "m")).toBe("5y");
    expect(rangeAutoExpandNote("3m", "m")).toBe("月足は5年表示");
    expect(rangeAutoExpandNote("5y", "m")).toBeUndefined();
    const am = buildAxis({ todayJst: today, range: "3m", tf: "m" });
    expect(am.range).toBe("5y");
    expect(am.selectedRange).toBe("3m");
    expect(am.to).toBe("2027-06-05");
    expect(am.dateToFrac(today)).toBeCloseTo(HERO_TODAY_FRAC, 10);
    const ticksM = axisTicks(am);
    expect(ticksM[0]).toMatchObject({ date: "2022-01-01", label: "2022/1" });
    expect(ticksM[1]).toMatchObject({ date: "2022-07-01", label: "7月" });
    expect(ticksM[ticksM.length - 1]).toMatchObject({
      date: "2027-01-01",
      label: "2027/1",
    });

    // Yearly: auto-expands 3m -> 5y, future is 3 years, ticks are calendar years
    expect(effectiveRangeForTf("3m", "y")).toBe("5y");
    expect(rangeAutoExpandNote("3m", "y")).toBe("年足は5年表示");
    expect(rangeAutoExpandNote("5y", "y")).toBeUndefined();
    const ay = buildAxis({ todayJst: today, range: "3m", tf: "y" });
    expect(ay.range).toBe("5y");
    expect(ay.selectedRange).toBe("3m");
    expect(ay.to).toBe("2029-12-05");
    expect(ay.dateToFrac(today)).toBeCloseTo(HERO_TODAY_FRAC, 10);
    const ticksY = axisTicks(ay);
    expect(ticksY.map((t) => t.label)).toEqual([
      "2022",
      "2023",
      "2024",
      "2025",
      "2026",
      "2027",
      "2028",
      "2029",
    ]);
  });
});
