import { describe, expect, it } from "vitest";

import { EVENT_DEFS, buildCalendarEvents } from "@/lib/bunseki/calendarEvents";

describe("calendarEvents", () => {
  it("flags koyomi, solar terms, and anomaly windows accurately for Dec 2026", () => {
    const days = buildCalendarEvents("2026-12-01", "2026-12-31");
    expect(days).toHaveLength(31);

    const byDate = new Map(days.map((d) => [d.date, d]));

    expect(byDate.get("2026-12-16")?.tensha).toBe(true);
    expect(byDate.get("2026-12-15")?.ichiryu).toBe(true);
    expect(byDate.get("2026-12-07")?.setsuiri).toBe("大雪");
    expect(byDate.get("2026-12-07")?.solarTerm).toBe("大雪");

    // 2026-12-11 is 2nd Friday of Dec 2026 -> Major SQ week (Mon Dec 7..Fri Dec 11)
    expect(byDate.get("2026-12-11")?.sqWeek).toBe(true);
    expect(byDate.get("2026-12-11")?.majorSq).toBe(true);
    expect(byDate.get("2026-12-07")?.sqWeek).toBe(true);
    expect(byDate.get("2026-12-14")?.sqWeek).toBe(false);

    // Year-end rally includes Dec 31
    expect(byDate.get("2026-12-31")?.yearEndRally).toBe(true);
    expect(byDate.get("2026-12-01")?.yearEndRally).toBe(false);

    // Dec is nov-apr half
    expect(byDate.get("2026-12-01")?.sellInMayHalf).toBe("nov-apr");
  });

  it("flags Sell in May half as may-oct in June", () => {
    const days = buildCalendarEvents("2026-06-01", "2026-06-05");
    expect(days[0].sellInMayHalf).toBe("may-oct");
  });

  it("flags astro events (fullMoon, newMoon, mercuryRetro, eclipse) and doyou", () => {
    const days = buildCalendarEvents("2026-01-01", "2026-12-31");
    expect(days.some((d) => d.fullMoon)).toBe(true);
    expect(days.some((d) => d.newMoon)).toBe(true);
    expect(days.some((d) => d.mercuryRetro)).toBe(true);
    expect(days.some((d) => d.doyou)).toBe(true);
    expect(days.some((d) => d.eclipse !== null)).toBe(true);
  });

  it("exports all 13 EVENT_DEFS (excluding eclipse)", () => {
    expect(EVENT_DEFS.map((e) => e.id)).toEqual([
      "ichiryu",
      "tensha",
      "taian",
      "doyou",
      "setsuiri",
      "fullMoon",
      "newMoon",
      "mercuryRetro",
      "rain",
      "yearEndRally",
      "sellInMay",
      "turnOfMonth",
      "sqWeek",
    ]);
    for (const def of EVENT_DEFS) {
      if (def.kind === "astro") {
        expect(def.note).toContain("天文の事実");
      }
      if (def.kind === "koyomi") {
        expect(def.note).toContain("暦（占い上の目安）");
      }
    }
  });
});
