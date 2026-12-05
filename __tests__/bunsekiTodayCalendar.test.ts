import { describe, expect, it } from "vitest";
import { buildTodayCalendarSummary } from "@/lib/bunseki/todayCalendar";
import { STAR_NAMES } from "@/lib/kigakuContent";
import { buildMonthlyCalendar } from "@/lib/monthlyCalendar";
import { buildTodayBoard } from "@/lib/todayDirections";

describe("buildTodayCalendarSummary", () => {
  const fixedNow = new Date("2026-12-05T10:00:00+09:00");

  it("matches underlying site functions for 2026-12-05", () => {
    const summary = buildTodayCalendarSummary(fixedNow);
    const board = buildTodayBoard(fixedNow);
    const cal = buildMonthlyCalendar(2026, 12);
    const todayEntry = cal.days.find((d) => d.date === "2026-12-05")!;

    expect(summary.date).toBe("2026-12-05");
    expect(summary.centerStar).toBe(board.center);
    expect(summary.centerStarName).toBe(STAR_NAMES[board.center]);
    expect(summary.common).toEqual(board.common);
    expect(summary.rokuyo).toBe(todayEntry.rokuyo);
    expect(summary.luckyLabels).toEqual(todayEntry.luckyLabels);
    expect(summary.kanshiDay).toBe(todayEntry.kanshi.day);
    expect(summary.inDoyou).toBe(todayEntry.inDoyou);
  });

  it("finds next 天赦日, 一粒万倍日, and recommended move date strictly after today", () => {
    const summary = buildTodayCalendarSummary(fixedNow);

    expect(summary.nextTensha).not.toBeNull();
    expect(summary.nextTensha!.date > "2026-12-05").toBe(true);
    expect(summary.nextTensha!.luckyLabels).toContain("天赦日");
    expect(summary.nextTensha!.daysUntil).toBeGreaterThan(0);

    expect(summary.nextIchiryu).not.toBeNull();
    expect(summary.nextIchiryu!.date > "2026-12-05").toBe(true);
    expect(summary.nextIchiryu!.luckyLabels).toContain("一粒万倍日");
    expect(summary.nextIchiryu!.daysUntil).toBeGreaterThan(0);

    expect(summary.nextRecommendedMove).not.toBeNull();
    expect(summary.nextRecommendedMove!.date > "2026-12-05").toBe(true);
    expect(["仏滅", "赤口"]).not.toContain(summary.nextRecommendedMove!.rokuyo);
  });

  it("identifies previous and next solar terms for 2026-12-05", () => {
    const summary = buildTodayCalendarSummary(fixedNow);

    expect(summary.previousSolarTerm?.name).toBe("小雪");
    expect(summary.nextSolarTerm?.name).toBe("大雪");
    expect(summary.nextSolarTerm?.date).toBe("2026-12-07");
    expect(summary.nextSolarTerm?.daysUntil).toBe(2);
  });
});
