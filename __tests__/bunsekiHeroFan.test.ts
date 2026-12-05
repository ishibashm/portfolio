import { describe, expect, it } from "vitest";

import { addDays } from "@/lib/bunseki/anomalyRules";
import type { DatePoint } from "@/lib/bunseki/correlation";
import { buildFanBand } from "@/lib/bunseki/hero";

function makeDailyPoints(
  count: number,
  endDate: string,
  fn: (i: number) => number,
): DatePoint[] {
  const start = addDays(endDate, -(count - 1));
  return Array.from({ length: count }, (_, i) => ({
    date: addDays(start, i),
    value: fn(i),
  }));
}

describe("bunseki hero fan band", () => {
  it("matches hand calculation for deterministic +1%/day pct series", () => {
    const today = "2026-12-05";
    // 250 daily observations ending on today: v(i) = 100 * 1.01^i
    const points = makeDailyPoints(250, today, (i) => 100 * 1.01 ** i);
    const anchorValue = points[points.length - 1].value;

    const fan = buildFanBand({
      points,
      kind: "pct",
      horizonDays: 5,
      lookbackYears: 5,
      todayJst: today,
    });

    expect(fan).not.toBeNull();
    expect(fan!.anchorDate).toBe(today);
    expect(fan!.anchorValue).toBeCloseTo(anchorValue, 8);
    expect(fan!.gapDays).toBe(0);
    // At h = 5, 250 - 5 = 245 pairs
    expect(fan!.n).toBe(245);
    expect(fan!.points).toHaveLength(5);

    for (let h = 1; h <= 5; h++) {
      const pt = fan!.points[h - 1];
      const expected = anchorValue * 1.01 ** h;
      expect(pt.date).toBe(addDays(today, h));
      expect(pt.horizonDays).toBe(h);
      expect(pt.p05).toBeCloseTo(expected, 6);
      expect(pt.p25).toBeCloseTo(expected, 6);
      expect(pt.p50).toBeCloseTo(expected, 6);
      expect(pt.p75).toBeCloseTo(expected, 6);
      expect(pt.p95).toBeCloseTo(expected, 6);
    }
  });

  it("matches hand calculation for deterministic +0.02/day diff series", () => {
    const today = "2026-12-05";
    const points = makeDailyPoints(250, today, (i) => 1.0 + i * 0.02);
    const anchorValue = points[points.length - 1].value;

    const fan = buildFanBand({
      points,
      kind: "diff",
      horizonDays: 10,
      lookbackYears: 5,
      todayJst: today,
    });

    expect(fan).not.toBeNull();
    expect(fan!.kind).toBe("diff");
    expect(fan!.n).toBe(240);
    expect(fan!.points).toHaveLength(10);

    for (let h = 1; h <= 10; h++) {
      const pt = fan!.points[h - 1];
      const expected = anchorValue + 0.02 * h;
      expect(pt.p05).toBeCloseTo(expected, 8);
      expect(pt.p50).toBeCloseTo(expected, 8);
      expect(pt.p95).toBeCloseTo(expected, 8);
    }
  });

  it("applies gapDays when the latest observation is earlier than todayJst", () => {
    const lastObsDate = "2026-12-03";
    const today = "2026-12-05"; // gap = 2 days
    const points = makeDailyPoints(260, lastObsDate, (i) => 100 * 1.01 ** i);
    const anchorValue = points[points.length - 1].value;

    const fan = buildFanBand({
      points,
      kind: "pct",
      horizonDays: 3,
      lookbackYears: 5,
      todayJst: today,
    });

    expect(fan).not.toBeNull();
    expect(fan!.anchorDate).toBe(lastObsDate);
    expect(fan!.gapDays).toBe(2);
    // For h=1 (2026-12-06), effectiveH = 1 + 2 = 3 days from 2026-12-03
    expect(fan!.points[0].date).toBe("2026-12-06");
    expect(fan!.points[0].p50).toBeCloseTo(anchorValue * 1.01 ** 3, 6);
    // For h=3 (2026-12-08), effectiveH = 3 + 2 = 5 days from 2026-12-03
    expect(fan!.points[2].date).toBe("2026-12-08");
    expect(fan!.points[2].p50).toBeCloseTo(anchorValue * 1.01 ** 5, 6);
  });

  it("computes ordered quantiles (p05 <= p25 <= p50 <= p75 <= p95) on varying data", () => {
    const today = "2026-12-05";
    // Alternating step sizes: +1, -0.5, +2, -1
    const steps = [1, -0.5, 2, -1];
    let acc = 100;
    const vals: number[] = [];
    for (let i = 0; i < 300; i++) {
      if (i > 0) acc += steps[i % steps.length];
      vals.push(acc);
    }
    const points = makeDailyPoints(300, today, (i) => vals[i]);

    const fan = buildFanBand({
      points,
      kind: "diff",
      horizonDays: 5,
      todayJst: today,
    });

    expect(fan).not.toBeNull();
    // For h=1, deltas repeat [-1, -0.5, 1, 2] evenly -> p25 < p50 < p75
    const h1 = fan!.points[0];
    expect(h1.p05).toBeLessThanOrEqual(h1.p25);
    expect(h1.p25).toBeLessThan(h1.p50);
    expect(h1.p50).toBeLessThan(h1.p75);
    expect(h1.p75).toBeLessThanOrEqual(h1.p95);
  });

  it("returns null when sample size n < 200", () => {
    const today = "2026-12-05";
    // 204 points with horizonDays=5 -> 199 pairs (< 200)
    const points = makeDailyPoints(204, today, (i) => 100 + i * 0.1);

    expect(
      buildFanBand({
        points,
        kind: "diff",
        horizonDays: 5,
        todayJst: today,
      }),
    ).toBeNull();

    // 205 points with horizonDays=5 -> 200 pairs (>= 200)
    const pointsEnough = makeDailyPoints(205, today, (i) => 100 + i * 0.1);
    const fan = buildFanBand({
      points: pointsEnough,
      kind: "diff",
      horizonDays: 5,
      todayJst: today,
    });
    expect(fan).not.toBeNull();
    expect(fan!.n).toBe(200);
  });
});
