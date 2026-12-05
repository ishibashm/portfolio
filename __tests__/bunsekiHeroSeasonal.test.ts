import { describe, expect, it } from "vitest";

import { addDays } from "@/lib/bunseki/anomalyRules";
import type { DatePoint } from "@/lib/bunseki/correlation";
import {
  buildAxis,
  climatologyBand,
  monthlySeasonBand,
} from "@/lib/bunseki/hero";

function makeMonthlyPoints(
  startYear: number,
  startMonth: number,
  count: number,
  fn: (idx: number, year: number, month: number) => number,
): DatePoint[] {
  const out: DatePoint[] = [];
  let y = startYear;
  let m = startMonth;
  for (let i = 0; i < count; i++) {
    out.push({
      date: `${y}-${String(m).padStart(2, "0")}-01`,
      value: fn(i, y, m),
    });
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return out;
}

describe("bunseki hero seasonal", () => {
  describe("climatologyBand", () => {
    it("matches hand calculation for +-3 day window across 3 years and handles missing (<3 years)", () => {
      const today = "2026-12-05";
      const axis = buildAxis({ todayJst: today, range: "3m" });

      // Put exact 1 observation per year on Dec 15 for 3 years: 2023=10, 2024=14, 2025=18
      // So for 2026-12-15 (and Dec 12..Dec 18), pool is [10, 14, 18] -> p25=12, p50=14, p75=16.
      // Put only 2 years on Nov 1: 2024=15, 2025=17 -> years=2 < 3 -> null!
      const temps: DatePoint[] = [
        { date: "2023-12-15", value: 10 },
        { date: "2024-12-15", value: 14 },
        { date: "2025-12-15", value: 18 },
        { date: "2024-11-01", value: 15 },
        { date: "2025-11-01", value: 17 },
      ];

      const band = climatologyBand(temps, today, axis);
      expect(band[0].date).toBe(axis.from);
      expect(band[band.length - 1].date).toBe(axis.to);

      const dec15 = band.find((p) => p.date === "2026-12-15")!;
      expect(dec15.years).toBe(3);
      expect(dec15.p25).toBeCloseTo(12, 8);
      expect(dec15.p50).toBeCloseTo(14, 8);
      expect(dec15.p75).toBeCloseTo(16, 8);

      // Dec 18 is +3 days from Dec 15 -> still included
      const dec18 = band.find((p) => p.date === "2026-12-18")!;
      expect(dec18.years).toBe(3);
      expect(dec18.p50).toBeCloseTo(14, 8);

      // Dec 19 is +4 days -> outside window -> missing
      const dec19 = band.find((p) => p.date === "2026-12-19")!;
      expect(dec19.years).toBe(0);
      expect(dec19.p50).toBeNull();

      // Nov 1 has only 2 years -> missing (null)
      const nov01 = band.find((p) => p.date === "2026-11-01")!;
      expect(nov01.years).toBe(2);
      expect(nov01.p25).toBeNull();
      expect(nov01.p50).toBeNull();
      expect(nov01.p75).toBeNull();
    });

    it("wraps across year boundary (Dec 31 / Jan 1) cleanly", () => {
      const today = "2026-12-05";
      const axis = buildAxis({ todayJst: today, range: "3m" });
      // 3 winters around Jan 1: Dec 30 and Jan 2 both fall within +-3 days of Jan 1
      const temps: DatePoint[] = [
        { date: "2022-12-30", value: 4 },
        { date: "2023-12-30", value: 6 },
        { date: "2024-12-30", value: 8 },
      ];
      const band = climatologyBand(temps, today, axis);
      const jan01 = band.find((p) => p.date === "2027-01-01")!;
      expect(jan01.years).toBe(3);
      expect(jan01.p50).toBeCloseTo(6, 8);
    });

    it("ignores data older than 5 years", () => {
      const today = "2026-12-05";
      const axis = buildAxis({ todayJst: today, range: "3m" });
      const tooOld = addDays(today, -1900);
      const temps: DatePoint[] = [
        { date: tooOld, value: 99 },
        { date: "2024-12-15", value: 10 },
        { date: "2025-12-15", value: 12 },
      ];
      const band = climatologyBand(temps, today, axis);
      const dec15 = band.find((p) => p.date === "2026-12-15")!;
      expect(dec15.years).toBe(2);
      expect(dec15.p50).toBeNull();
    });
  });

  describe("monthlySeasonBand", () => {
    it("matches hand calculation for pct series (+2% every month)", () => {
      const today = "2026-12-05";
      const axis = buildAxis({ todayJst: today, range: "1y" }); // axis.to = 2027-02-03

      // 48 months from 2022-11 to 2026-10 (latest = 2026-10-01)
      // Every month grows by exact +2%
      const points = makeMonthlyPoints(2022, 11, 48, (i) => 100 * 1.02 ** i);
      const latestVal = points[points.length - 1].value;

      const band = monthlySeasonBand(points, axis, "pct");
      expect(band).not.toBeNull();
      expect(band!.kind).toBe("pct");
      expect(band!.anchorDate).toBe("2026-10-01");
      expect(band!.anchorValue).toBeCloseTo(latestVal, 8);
      // Future months from 2026-11-01 up to 2027-02-01 (<= 2027-02-03): Nov, Dec, Jan, Feb
      expect(band!.points.map((p) => p.date)).toEqual([
        "2026-11-01",
        "2026-12-01",
        "2027-01-01",
        "2027-02-01",
      ]);

      for (let step = 1; step <= 4; step++) {
        const pt = band!.points[step - 1];
        const expected = latestVal * 1.02 ** step;
        expect(pt.p25).toBeCloseTo(expected, 6);
        expect(pt.p50).toBeCloseTo(expected, 6);
        expect(pt.p75).toBeCloseTo(expected, 6);
      }
    });

    it("matches hand calculation for diff series (e.g., 景況感DI)", () => {
      const today = "2026-12-05";
      const axis = buildAxis({ todayJst: today, range: "3m" }); // axis.to = 2027-01-19

      // 48 months from 2022-11 to 2026-10: +1.5 pt every month
      const points = makeMonthlyPoints(2022, 11, 48, (i) => 40 + i * 1.5);
      const latestVal = points[points.length - 1].value;

      const band = monthlySeasonBand(points, axis, "diff");
      expect(band).not.toBeNull();
      expect(band!.kind).toBe("diff");
      expect(band!.points.map((p) => p.date)).toEqual([
        "2026-11-01",
        "2026-12-01",
        "2027-01-01",
      ]);
      expect(band!.points[0].p50).toBeCloseTo(latestVal + 1.5, 8);
      expect(band!.points[1].p50).toBeCloseTo(latestVal + 3.0, 8);
      expect(band!.points[2].p50).toBeCloseTo(latestVal + 4.5, 8);
    });

    it("returns null when history is shorter than 3 years", () => {
      const today = "2026-12-05";
      const axis = buildAxis({ todayJst: today, range: "1y" });
      // Only 24 months (2 years)
      const shortPoints = makeMonthlyPoints(2024, 11, 24, (i) => 100 + i);
      expect(monthlySeasonBand(shortPoints, axis, "pct")).toBeNull();
      expect(monthlySeasonBand(shortPoints, axis, "diff")).toBeNull();
    });
  });
});
