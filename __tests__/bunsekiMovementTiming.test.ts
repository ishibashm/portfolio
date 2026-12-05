import { describe, expect, it } from "vitest";

import {
  MOVEMENT_LINKS,
  MOVEMENT_NOTE,
  nextMoveDays,
} from "@/lib/bunseki/movementTiming";
import { buildMonthlyCalendar } from "@/lib/monthlyCalendar";

describe("movementTiming", () => {
  it("returns upcoming recommended days strictly after todayJst with calendar and astro facts", () => {
    const today = "2026-12-05";
    const days = nextMoveDays(today, 2);
    expect(days).toHaveLength(2);

    for (const item of days) {
      expect(item.date > today).toBe(true);
      expect(item.daysUntil).toBeGreaterThan(0);
      expect(item.astrology).toBe(true);

      // Must satisfy buildMonthlyCalendar recommended conditions
      const y = Number(item.date.slice(0, 4));
      const m = Number(item.date.slice(5, 7));
      const cal = buildMonthlyCalendar(y, m);
      const found = cal.recommended.find((d) => d.date === item.date);
      expect(found).toBeDefined();
      expect(["仏滅", "赤口"]).not.toContain(item.rokuyo);
      expect(item.rokuyo === "大安" || item.luckyLabels.length > 0).toBe(true);

      // Must separate astro facts from astrology label and omit directions
      expect(item.text).toContain("引越し・旅行：");
      expect(item.text).toContain("（天文の事実）");
      expect(item.text).toContain("占い上の目安");
      expect(item.text).not.toContain("\n");
      expect(item.links).toEqual(MOVEMENT_LINKS);
    }

    // Strictly ascending dates
    expect(days[0].date < days[1].date).toBe(true);

    // Note mentions weather exclusion and direction links
    expect(MOVEMENT_NOTE).toContain("天気");
    expect(MOVEMENT_NOTE).toContain("本命星");
    expect(MOVEMENT_LINKS.map((l) => l.href)).toEqual([
      "/houi/today",
      "/houi/planner",
      "/calendar",
    ]);
  });

  it("rolls across month and year boundaries when end of month has no remaining recommended days", () => {
    const days = nextMoveDays("2026-12-30", 3);
    expect(days).toHaveLength(3);
    expect(days.every((d) => d.date > "2026-12-30")).toBe(true);
    // At least the 2nd/3rd candidate must be in 2027-01 or later
    expect(days.some((d) => d.date >= "2027-01-01")).toBe(true);
  });
});
