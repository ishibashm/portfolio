import fs from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  addDays,
  defaultTermDate,
  diffDays,
  isWeekday,
  periodState,
  sellInMay,
  setsubunHigan,
  sqWeek,
  turnOfMonth,
  weekdayOf,
  yearEndRally,
} from "@/lib/bunseki/anomalyRules";

const SRC_DIR = path.join(__dirname, "..", "src", "lib", "bunseki");

describe("anomalyRules", () => {
  it("date helpers work with UTC calendar arithmetic", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(diffDays("2026-12-05", "2026-12-24")).toBe(19);
    expect(weekdayOf("2026-12-05")).toBe(6); // Sat
    expect(isWeekday("2026-12-05")).toBe(false);
    expect(isWeekday("2026-12-07")).toBe(true); // Mon
    expect(periodState("2026-12-10", "2026-12-01", "2026-12-05")).toBeNull();
  });

  it("computes yearEndRally (Santa Claus rally) windows", () => {
    const dec5 = yearEndRally("2026-12-05");
    expect(dec5.state).toEqual({
      state: "upcoming",
      start: "2026-12-24",
      end: "2027-01-05",
      daysUntil: 19,
    });
    expect(dec5.approxNote.length).toBeGreaterThan(0);

    const jan2 = yearEndRally("2027-01-02");
    expect(jan2.state).toEqual({
      state: "in",
      start: "2026-12-24",
      end: "2027-01-05",
      daysLeft: 3,
    });
  });

  it("computes setsubunHigan using defaultTermDate", () => {
    // 2026 spring: 春分 2026-03-20 -> 彼岸 2026-03-17..2026-03-23 (NAOJ 暦要項)
    const spring2026 = setsubunHigan("2026-03-18");
    expect(spring2026.next).toHaveLength(1);
    expect(spring2026.next[0]).toEqual({
      label: "春の彼岸",
      start: "2026-03-17",
      end: "2026-03-23",
      state: {
        state: "in",
        start: "2026-03-17",
        end: "2026-03-23",
        daysLeft: 5,
      },
    });

    // Late 2026 rolls over to 2027 events
    const risshun2027 = defaultTermDate(2027, "立春");
    const shunbun2027 = defaultTermDate(2027, "春分");
    expect(risshun2027).toBe("2027-02-04");
    expect(shunbun2027).not.toBeNull();

    const dec2026 = setsubunHigan("2026-12-05");
    expect(dec2026.next).toHaveLength(2);
    expect(dec2026.next[0].label).toBe("節分");
    expect(dec2026.next[0].start).toBe(addDays(risshun2027!, -1));
    expect(dec2026.next[0].end).toBe(addDays(risshun2027!, -1));
    expect(dec2026.next[0].state.state).toBe("upcoming");

    expect(dec2026.next[1].label).toBe("春の彼岸");
    expect(dec2026.next[1].start).toBe(addDays(shunbun2027!, -3));
    expect(dec2026.next[1].end).toBe(addDays(shunbun2027!, 3));
  });

  it("computes sellInMay phase boundaries", () => {
    expect(sellInMay("2026-04-30")).toEqual({
      phase: "nov-apr",
      phaseLabel: "11〜4月",
      nextSwitch: "2026-05-01",
      daysToSwitch: 1,
    });
    expect(sellInMay("2026-05-01")).toEqual({
      phase: "may-oct",
      phaseLabel: "5〜10月",
      nextSwitch: "2026-11-01",
      daysToSwitch: 184,
    });
    expect(sellInMay("2026-10-31")).toEqual({
      phase: "may-oct",
      phaseLabel: "5〜10月",
      nextSwitch: "2026-11-01",
      daysToSwitch: 1,
    });
    expect(sellInMay("2026-11-01")).toEqual({
      phase: "nov-apr",
      phaseLabel: "11〜4月",
      nextSwitch: "2027-05-01",
      daysToSwitch: 181,
    });
  });

  it("computes turnOfMonth windows (weekdays only)", () => {
    // Nov 2026 last weekday = Mon 2026-11-30; Dec 2026 3rd weekday = Thu 2026-12-03
    const dec2 = turnOfMonth("2026-12-02");
    expect(dec2.start).toBe("2026-11-30");
    expect(dec2.end).toBe("2026-12-03");
    expect(dec2.state).toEqual({
      state: "in",
      start: "2026-11-30",
      end: "2026-12-03",
      daysLeft: 1,
    });

    // After Dec 3 -> next window is Dec 2026 last weekday (Thu 2026-12-31) .. Jan 2027 3rd weekday (Tue 2027-01-05)
    const dec5 = turnOfMonth("2026-12-05");
    expect(dec5.start).toBe("2026-12-31");
    expect(dec5.end).toBe("2027-01-05");
    expect(dec5.state).toEqual({
      state: "upcoming",
      start: "2026-12-31",
      end: "2027-01-05",
      daysUntil: 26,
    });
    expect(dec5.approxNote.length).toBeGreaterThan(0);
  });

  it("computes sqWeek including major SQ dates in 2026", () => {
    expect(sqWeek("2026-03-01")).toMatchObject({
      sqDate: "2026-03-13",
      major: true,
      weekStart: "2026-03-09",
    });
    expect(sqWeek("2026-06-01")).toMatchObject({
      sqDate: "2026-06-12",
      major: true,
      weekStart: "2026-06-08",
    });
    expect(sqWeek("2026-09-01")).toMatchObject({
      sqDate: "2026-09-11",
      major: true,
      weekStart: "2026-09-07",
    });

    expect(sqWeek("2026-12-05")).toEqual({
      sqDate: "2026-12-11",
      major: true,
      weekStart: "2026-12-07",
      state: {
        state: "upcoming",
        start: "2026-12-07",
        end: "2026-12-11",
        daysUntil: 2,
      },
    });

    expect(sqWeek("2026-12-09")).toEqual({
      sqDate: "2026-12-11",
      major: true,
      weekStart: "2026-12-07",
      state: {
        state: "in",
        start: "2026-12-07",
        end: "2026-12-11",
        daysLeft: 2,
      },
    });
  });

  it("contains no 'use client' directive in seasonalStats.ts or anomalyRules.ts", () => {
    for (const file of ["seasonalStats.ts", "anomalyRules.ts"]) {
      const content = fs
        .readFileSync(path.join(SRC_DIR, file), "utf8")
        .toLowerCase();
      expect(content).not.toContain("use client");
    }
  });
});
