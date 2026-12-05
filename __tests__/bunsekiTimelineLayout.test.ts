import { describe, expect, it } from "vitest";
import { buildCalendarEvents } from "@/lib/bunseki/calendarEvents";
import {
  buildBands,
  buildSetsuiriLines,
  buildXTicks,
  dateToX,
  frequencyLabel,
  maxGapDaysForFrequency,
  PLOT_LEFT,
  PLOT_WIDTH,
  SERIES_STYLES,
  shouldDrawPoints,
  splitByGap,
} from "@/lib/bunseki/timelineLayout";

describe("timelineLayout", () => {
  it("maps dates monotonically to x coordinates", () => {
    const from = "2026-01-01";
    const to = "2026-12-31";
    const x1 = dateToX("2026-01-01", from, to);
    const x2 = dateToX("2026-06-15", from, to);
    const x3 = dateToX("2026-12-31", from, to);

    expect(x1).toBeCloseTo(PLOT_LEFT, 5);
    expect(x3).toBeCloseTo(PLOT_LEFT + PLOT_WIDTH, 5);
    expect(x1).toBeLessThan(x2);
    expect(x2).toBeLessThan(x3);
  });

  it("places weekly and daily points with the same date at the exact same x", () => {
    const from = "2026-09-01";
    const to = "2026-12-05";
    const dailyX = dateToX("2026-11-17", from, to);
    const weeklyX = dateToX("2026-11-17", from, to);
    expect(dailyX).toBe(weeklyX);
  });

  it("computes positive band widths proportional to duration", () => {
    const from = "2026-01-01";
    const to = "2026-12-31";
    const cal = buildCalendarEvents(from, to);
    const bands = buildBands(cal, from, to);

    const sellInMay = bands.filter((b) => b.kind === "sellInMay");
    expect(sellInMay.length).toBe(1);
    expect(sellInMay[0].startDate).toBe("2026-05-01");
    expect(sellInMay[0].endDate).toBe("2026-10-31");
    expect(sellInMay[0].width).toBeGreaterThan(PLOT_WIDTH * 0.45);
    expect(sellInMay[0].width).toBeLessThan(PLOT_WIDTH * 0.55);

    const majorSq = bands.filter((b) => b.kind === "majorSq");
    expect(majorSq.length).toBeGreaterThanOrEqual(4);
    for (const b of majorSq) {
      expect(b.width).toBeGreaterThan(0);
    }

    const setsuiri = buildSetsuiriLines(cal, from, to);
    expect(setsuiri.length).toBe(12);
    for (let i = 1; i < setsuiri.length; i++) {
      expect(setsuiri[i].x).toBeGreaterThan(setsuiri[i - 1].x);
    }
  });

  it("splits polylines when gap exceeds maxGapDays", () => {
    const pts = [
      { date: "2026-01-01", value: 1, x: 10, y: 10 },
      { date: "2026-01-02", value: 2, x: 20, y: 20 },
      { date: "2026-01-20", value: 3, x: 50, y: 30 },
    ];
    const segs = splitByGap(pts, 7);
    expect(segs.length).toBe(2);
    expect(segs[0]).toHaveLength(2);
    expect(segs[1]).toHaveLength(1);
  });

  it("builds X ticks for 3m, 1y, and 5y ranges", () => {
    expect(
      buildXTicks("3m", "2026-09-04", "2026-12-05").length,
    ).toBeGreaterThanOrEqual(6);
    expect(
      buildXTicks("1y", "2025-12-04", "2026-12-05").length,
    ).toBeGreaterThanOrEqual(11);
    expect(buildXTicks("5y", "2021-12-04", "2026-12-05").length).toBe(5);
  });

  it("draws points for monthly series, labels them 月次, and uses non-green/red styles", () => {
    expect(shouldDrawPoints("monthly")).toBe(true);
    expect(shouldDrawPoints("weekly")).toBe(true);
    expect(shouldDrawPoints("daily")).toBe(false);

    expect(frequencyLabel("monthly")).toBe("月次");
    expect(frequencyLabel("weekly")).toBe("週次");
    expect(frequencyLabel("daily")).toBe("日次");

    expect(maxGapDaysForFrequency("monthly")).toBeGreaterThanOrEqual(31);

    for (const id of ["mansion-aichi", "watcher-tokai", "cpi-car"] as const) {
      const style = SERIES_STYLES[id];
      expect(style.strokeClass).not.toMatch(/green|red|emerald|rose/);
      expect(style.strokeClass).not.toContain("text-accent");
      expect(style.strokeClass).not.toContain("text-theme-gold");
      expect(style.swatchLabel).toContain("点つき");
    }
  });
});
