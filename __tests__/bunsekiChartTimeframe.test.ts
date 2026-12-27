import { describe, expect, it } from "vitest";

import { addDays } from "@/lib/bunseki/anomalyRules";
import {
  addBars,
  aggregateClose,
  aggregateMean,
  aggregateOhlc,
  allowedTfForFrequency,
  barFan,
  DEFAULT_FAN_HORIZON_BARS,
  drawModeForFrequency,
  monthlyOnlyAggregate,
  parseTf,
  TF_BARS_PER_YEAR,
  TF_LABEL,
  tfBarDays,
  toDailyOhlc,
  unitLabel,
} from "@/lib/bunseki/chart/timeframe";
import type { DatePoint } from "@/lib/bunseki/correlation";

function makeDaily(
  start: string,
  count: number,
  fn: (i: number) => number,
): DatePoint[] {
  return Array.from({ length: count }, (_, i) => ({
    date: addDays(start, i),
    value: fn(i),
  }));
}

function makeByBars(
  start: string,
  tf: "d" | "w" | "m" | "y",
  count: number,
  fn: (i: number) => number,
): DatePoint[] {
  return Array.from({ length: count }, (_, i) => ({
    date: addBars(start, tf, i),
    value: fn(i),
  }));
}

describe("bunseki chart timeframe", () => {
  it("parses timeframe values and exposes labels and calendar bar counts", () => {
    expect(parseTf("d")).toBe("d");
    expect(parseTf("w")).toBe("w");
    expect(parseTf("m")).toBe("m");
    expect(parseTf("y")).toBe("y");
    expect(parseTf(" w ")).toBe("w");
    expect(parseTf(["m", "d"])).toBe("m");
    expect(parseTf(undefined)).toBe("d");
    expect(parseTf(null)).toBe("d");
    expect(parseTf("1h")).toBe("d");
    expect(parseTf("5m")).toBe("d");
    expect(parseTf("")).toBe("d");

    expect(TF_LABEL).toEqual({
      d: "日足",
      w: "週足",
      m: "月足",
      y: "年足",
    });
    expect(TF_BARS_PER_YEAR.d).not.toBe(252);
    expect(TF_BARS_PER_YEAR).toEqual({ d: 365, w: 52, m: 12, y: 1 });
    expect(DEFAULT_FAN_HORIZON_BARS).toEqual({ d: 45, w: 8, m: 6, y: 3 });

    expect(unitLabel("d")).toBe("日");
    expect(unitLabel("w")).toBe("週");
    expect(unitLabel("m")).toBe("か月");
    expect(unitLabel("y")).toBe("年");

    expect(tfBarDays("d")).toBe(1);
    expect(tfBarDays("w")).toBe(7);
    expect(tfBarDays("m")).toBe(30);
    expect(tfBarDays("y")).toBe(365);
  });

  it("builds daily OHLC from closes with open = previous close", () => {
    const pts: DatePoint[] = [
      { date: "2026-01-05", value: 100 },
      { date: "2026-01-06", value: 104 },
      { date: "2026-01-07", value: 101 },
    ];
    expect(toDailyOhlc(pts)).toEqual([
      { date: "2026-01-05", open: 100, high: 100, low: 100, close: 100, n: 1 },
      { date: "2026-01-06", open: 100, high: 104, low: 100, close: 104, n: 1 },
      { date: "2026-01-07", open: 104, high: 104, low: 101, close: 101, n: 1 },
    ]);
    expect(aggregateOhlc(pts, "d")).toEqual(toDailyOhlc(pts));
  });

  it("aggregates weekly OHLC using ISO Monday weeks across year boundaries and missing days", () => {
    // 2025-12-29 is Mon, 2026-01-04 is Sun -> same ISO week across 2025/2026
    // 2026-01-05 is Mon -> next ISO week
    const pts: DatePoint[] = [
      { date: "2025-12-26", value: 150 }, // Fri (week of 2025-12-22)
      { date: "2025-12-29", value: 152 }, // Mon (week of 2025-12-29)
      { date: "2025-12-30", value: 158 }, // Tue (high)
      // 2025-12-31, 2026-01-01 missing
      { date: "2026-01-02", value: 149 }, // Fri (low)
      { date: "2026-01-04", value: 155 }, // Sun (close of ISO week)
      { date: "2026-01-05", value: 160 }, // Mon (new week)
      { date: "2026-01-07", value: 157 }, // Wed
    ];

    expect(aggregateOhlc(pts, "w")).toEqual([
      { date: "2025-12-26", open: 150, high: 150, low: 150, close: 150, n: 1 },
      { date: "2026-01-04", open: 152, high: 158, low: 149, close: 155, n: 4 },
      { date: "2026-01-07", open: 160, high: 160, low: 157, close: 157, n: 2 },
    ]);

    expect(aggregateClose(pts, "w")).toEqual([
      { date: "2025-12-26", value: 150 },
      { date: "2026-01-04", value: 155 },
      { date: "2026-01-07", value: 157 },
    ]);

    // 2023-01-01 is Sunday -> belongs to ISO week starting 2022-12-26
    const sunNewYear: DatePoint[] = [
      { date: "2022-12-28", value: 130 },
      { date: "2023-01-01", value: 132 },
      { date: "2023-01-02", value: 131 }, // Mon -> next week
    ];
    expect(aggregateOhlc(sunNewYear, "w")).toEqual([
      { date: "2023-01-01", open: 130, high: 132, low: 130, close: 132, n: 2 },
      { date: "2023-01-02", open: 131, high: 131, low: 131, close: 131, n: 1 },
    ]);
  });

  it("aggregates monthly and yearly OHLC with calendar boundaries and unsorted/NaN input", () => {
    const pts: DatePoint[] = [
      { date: "2025-02-10", value: 110 },
      { date: "2025-01-20", value: 105 },
      { date: "2025-01-05", value: 100 },
      { date: "2025-01-12", value: 98 },
      { date: "2025-01-15", value: Number.NaN },
      { date: "2025-02-28", value: 108 },
      { date: "2026-01-06", value: 120 },
      { date: "2026-03-15", value: 115 },
    ];

    expect(aggregateOhlc(pts, "m")).toEqual([
      { date: "2025-01-20", open: 100, high: 105, low: 98, close: 105, n: 3 },
      { date: "2025-02-28", open: 110, high: 110, low: 108, close: 108, n: 2 },
      { date: "2026-01-06", open: 120, high: 120, low: 120, close: 120, n: 1 },
      { date: "2026-03-15", open: 115, high: 115, low: 115, close: 115, n: 1 },
    ]);

    expect(aggregateOhlc(pts, "y")).toEqual([
      { date: "2025-02-28", open: 100, high: 110, low: 98, close: 108, n: 5 },
      { date: "2026-03-15", open: 120, high: 120, low: 115, close: 115, n: 2 },
    ]);

    expect(aggregateClose(pts, "y")).toEqual([
      { date: "2025-02-28", value: 108 },
      { date: "2026-03-15", value: 115 },
    ]);

    const meanM = aggregateMean(pts, "m");
    expect(meanM).toHaveLength(4);
    expect(meanM[0].date).toBe("2025-01-20");
    expect(meanM[0].value).toBeCloseTo((100 + 98 + 105) / 3, 10);
    expect(meanM[1]).toEqual({ date: "2025-02-28", value: 109 });
  });

  it("handles monthlyOnlyAggregate across d, w, m, y and frequency rules", () => {
    const monthly: DatePoint[] = [
      { date: "2025-01-01", value: 100 },
      { date: "2025-06-01", value: 106 },
      { date: "2025-12-01", value: 103 },
      { date: "2026-01-01", value: 104 },
      { date: "2026-04-01", value: 109 },
    ];

    const asDaily = monthlyOnlyAggregate(monthly, "d");
    expect(asDaily.drawAs).toBe("monthly-points");
    expect(asDaily.points).toEqual(monthly);
    expect(asDaily.ohlc).toEqual([]);

    const asWeekly = monthlyOnlyAggregate(monthly, "w");
    expect(asWeekly.drawAs).toBe("monthly-points");
    expect(asWeekly.points).toEqual(monthly);

    const asMonthly = monthlyOnlyAggregate(monthly, "m");
    expect(asMonthly.drawAs).toBe("monthly");
    expect(asMonthly.points).toEqual(monthly);
    expect(asMonthly.ohlc).toHaveLength(5);

    const asYearly = monthlyOnlyAggregate(monthly, "y");
    expect(asYearly.drawAs).toBe("yearly");
    expect(asYearly.points).toEqual([
      { date: "2025-12-01", value: 103 },
      { date: "2026-04-01", value: 109 },
    ]);
    expect(asYearly.ohlc).toEqual([
      { date: "2025-12-01", open: 100, high: 106, low: 100, close: 103, n: 3 },
      { date: "2026-04-01", open: 104, high: 109, low: 104, close: 109, n: 2 },
    ]);

    expect(allowedTfForFrequency("daily")).toEqual(["d", "w", "m", "y"]);
    expect(allowedTfForFrequency("weekly")).toEqual(["w", "m", "y"]);
    expect(allowedTfForFrequency("monthly")).toEqual(["m", "y"]);

    expect(drawModeForFrequency("daily", "d")).toBe("bars");
    expect(drawModeForFrequency("weekly", "d")).toBe("weekly-points");
    expect(drawModeForFrequency("weekly", "w")).toBe("bars");
    expect(drawModeForFrequency("monthly", "d")).toBe("monthly-points");
    expect(drawModeForFrequency("monthly", "w")).toBe("monthly-points");
    expect(drawModeForFrequency("monthly", "m")).toBe("bars");
  });

  it("handles addBars month-end clamping, leap years, and negative offsets", () => {
    expect(addBars("2026-01-31", "d", 3)).toBe("2026-02-03");
    expect(addBars("2026-01-31", "w", 2)).toBe("2026-02-14");

    // Month-end clamping in non-leap and leap years
    expect(addBars("2026-01-31", "m", 1)).toBe("2026-02-28");
    expect(addBars("2024-01-31", "m", 1)).toBe("2024-02-29");
    expect(addBars("2026-01-31", "m", 2)).toBe("2026-03-31");
    expect(addBars("2026-01-31", "m", 3)).toBe("2026-04-30");
    expect(addBars("2026-03-31", "m", -1)).toBe("2026-02-28");
    expect(addBars("2026-01-15", "m", -1)).toBe("2025-12-15");
    expect(addBars("2026-11-30", "m", 2)).toBe("2027-01-30");

    // Leap day with yearly bars
    expect(addBars("2024-02-29", "y", 1)).toBe("2025-02-28");
    expect(addBars("2024-02-29", "y", 4)).toBe("2028-02-29");
    expect(addBars("2026-12-05", "y", -5)).toBe("2021-12-05");
  });

  describe("barFan", () => {
    it("matches hand calculation for arithmetic (diff) weekly series", () => {
      const start = "2025-01-06";
      const closes = makeByBars(start, "w", 60, (i) => 100 + 2 * i);
      const todayJst = closes[closes.length - 1].date;
      const anchorValue = closes[closes.length - 1].value;

      const fan = barFan({
        closes,
        kind: "diff",
        tf: "w",
        todayJst,
      });

      expect(fan).not.toBeNull();
      expect(fan!.tf).toBe("w");
      expect(fan!.points).toHaveLength(8);
      expect(fan!.n).toBe(60 - 8);
      expect(fan!.anchorDate).toBe(todayJst);
      expect(fan!.anchorValue).toBe(anchorValue);

      for (let h = 1; h <= 8; h++) {
        const pt = fan!.points[h - 1];
        const expected = anchorValue + 2 * h;
        expect(pt.horizonBars).toBe(h);
        expect(pt.date).toBe(addBars(todayJst, "w", h));
        expect(pt.p05).toBeCloseTo(expected, 8);
        expect(pt.p25).toBeCloseTo(expected, 8);
        expect(pt.p50).toBeCloseTo(expected, 8);
        expect(pt.p75).toBeCloseTo(expected, 8);
        expect(pt.p95).toBeCloseTo(expected, 8);
      }
    });

    it("matches hand calculation for geometric (pct) monthly series", () => {
      const closes = makeByBars("2022-01-31", "m", 48, (i) => 100 * 1.02 ** i);
      const todayJst = closes[closes.length - 1].date;
      const anchorValue = closes[closes.length - 1].value;

      const fan = barFan({
        closes,
        kind: "pct",
        tf: "m",
        todayJst,
      });

      expect(fan).not.toBeNull();
      expect(fan!.points).toHaveLength(6);
      expect(fan!.n).toBe(48 - 6);

      for (let h = 1; h <= 6; h++) {
        const pt = fan!.points[h - 1];
        const expected = anchorValue * 1.02 ** h;
        expect(pt.date).toBe(addBars(todayJst, "m", h));
        expect(pt.p05).toBeCloseTo(expected, 6);
        expect(pt.p50).toBeCloseTo(expected, 6);
        expect(pt.p95).toBeCloseTo(expected, 6);
      }
    });

    it("enforces sample thresholds (30 for d/w, 12 for m/y) and supports yearly bars", () => {
      // Weekly with horizonBars=8: 37 bars -> 29 pairs (<30 -> null); 38 bars -> 30 pairs (ok)
      const wShort = makeByBars("2025-01-06", "w", 37, (i) => 100 + i);
      expect(
        barFan({
          closes: wShort,
          kind: "diff",
          tf: "w",
          todayJst: wShort[wShort.length - 1].date,
        }),
      ).toBeNull();

      const wOk = makeByBars("2025-01-06", "w", 38, (i) => 100 + i);
      const wFan = barFan({
        closes: wOk,
        kind: "diff",
        tf: "w",
        todayJst: wOk[wOk.length - 1].date,
      });
      expect(wFan).not.toBeNull();
      expect(wFan!.n).toBe(30);

      // Monthly with horizonBars=6: 17 bars -> 11 pairs (<12 -> null); 18 bars -> 12 pairs (ok)
      const mShort = makeByBars("2024-01-31", "m", 17, (i) => 100 + i);
      expect(
        barFan({
          closes: mShort,
          kind: "diff",
          tf: "m",
          todayJst: mShort[mShort.length - 1].date,
        }),
      ).toBeNull();

      const mOk = makeByBars("2024-01-31", "m", 18, (i) => 100 + i);
      const mFan = barFan({
        closes: mOk,
        kind: "diff",
        tf: "m",
        todayJst: mOk[mOk.length - 1].date,
      });
      expect(mFan).not.toBeNull();
      expect(mFan!.n).toBe(12);

      // Yearly with horizonBars=3: 14 bars -> 11 pairs (<12 -> null); 15 bars -> 12 pairs (ok)
      const yShort = makeByBars("2013-12-31", "y", 14, (i) => 100 + 5 * i);
      expect(
        barFan({
          closes: yShort,
          kind: "diff",
          tf: "y",
          todayJst: yShort[yShort.length - 1].date,
        }),
      ).toBeNull();

      const yOk = makeByBars("2012-12-31", "y", 15, (i) => 100 + 5 * i);
      const yFan = barFan({
        closes: yOk,
        kind: "diff",
        tf: "y",
        todayJst: yOk[yOk.length - 1].date,
      });
      expect(yFan).not.toBeNull();
      expect(yFan!.n).toBe(12);
      expect(yFan!.points).toHaveLength(3);
      expect(yFan!.points[2].date).toBe("2029-12-31");
      expect(yFan!.points[2].p50).toBeCloseTo(
        yOk[yOk.length - 1].value + 15,
        8,
      );
    });

    it("computes hand-verified quantiles on varying steps and honors lookbackBars", () => {
      // Alternating steps: +2, -1, +4, -2 -> 1-bar deltas cycle [-2, -1, 2, 4]
      const steps = [2, -1, 4, -2];
      let cur = 100;
      const vals = [cur];
      for (let i = 1; i < 81; i++) {
        cur += steps[(i - 1) % steps.length];
        vals.push(cur);
      }
      const closes = makeDaily("2026-01-01", vals.length, (i) => vals[i]);
      const todayJst = closes[closes.length - 1].date;

      const fan = barFan({
        closes,
        kind: "diff",
        horizonBars: 2,
        lookbackBars: 41, // 40 1-bar deltas: 10 copies each of -2, -1, 2, 4
        tf: "d",
        todayJst,
      });

      expect(fan).not.toBeNull();
      expect(fan!.n).toBe(39); // at h=2: 41 - 2 = 39
      const h1 = fan!.points[0];
      // Sorted 40 deltas: 0..9 = -2, 10..19 = -1, 20..29 = 2, 30..39 = 4
      // p50 at pos = 0.5 * 39 = 19.5 -> (-1 + 2) / 2 = 0.5
      // p05 at pos = 0.05 * 39 = 1.95 -> -2
      // p95 at pos = 0.95 * 39 = 37.05 -> 4
      expect(h1.p05).toBeCloseTo(fan!.anchorValue - 2, 8);
      expect(h1.p50).toBeCloseTo(fan!.anchorValue + 0.5, 8);
      expect(h1.p95).toBeCloseTo(fan!.anchorValue + 4, 8);
      expect(h1.p05).toBeLessThanOrEqual(h1.p25);
      expect(h1.p25).toBeLessThan(h1.p50);
      expect(h1.p50).toBeLessThan(h1.p75);
      expect(h1.p75).toBeLessThanOrEqual(h1.p95);
    });
  });
});
