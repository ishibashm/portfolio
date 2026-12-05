import { describe, expect, it } from "vitest";

import { addDays, isWeekday } from "@/lib/bunseki/anomalyRules";
import type { DatePoint } from "@/lib/bunseki/correlation";
import {
  anchorEventPath,
  EVENT_AVG_LABEL,
  eventWindowAverage,
  findFutureEvents,
  pastEventDates,
} from "@/lib/bunseki/hero";

function makeWeekdayDates(count: number, startDate: string): string[] {
  const dates: string[] = [];
  let cur = startDate;
  while (dates.length < count) {
    if (isWeekday(cur)) {
      dates.push(cur);
    }
    cur = addDays(cur, 1);
  }
  return dates;
}

describe("bunseki hero events", () => {
  it("exports the exact EVENT_AVG_LABEL disclaimer", () => {
    expect(EVENT_AVG_LABEL).toBe(
      "過去の同じイベント前後の平均（予測ではありません）",
    );
  });

  it("finds future newMoon, fullMoon, setsuiri, and sq events in chronological order", () => {
    const today = "2026-12-05";
    const events = findFutureEvents(today, 60);
    expect(events.length).toBeGreaterThanOrEqual(4);

    // Strictly after today and within 60 days
    for (const ev of events) {
      expect(ev.date > today).toBe(true);
      expect(ev.daysUntil).toBeGreaterThanOrEqual(1);
      expect(ev.daysUntil).toBeLessThanOrEqual(60);
    }

    // Chronological order
    for (let i = 1; i < events.length; i++) {
      expect(events[i].date >= events[i - 1].date).toBe(true);
    }

    // All 4 event types should appear within 60 days
    const types = new Set(events.map((e) => e.type));
    expect(types.has("newMoon")).toBe(true);
    expect(types.has("fullMoon")).toBe(true);
    expect(types.has("setsuiri")).toBe(true);
    expect(types.has("sq")).toBe(true);

    // SQ in Dec 2026 is 2026-12-11 (2nd Friday, major SQ)
    expect(events.some((e) => e.type === "sq" && e.date === "2026-12-11")).toBe(
      true,
    );
  });

  it("returns 5 years of past event dates for each event type (well above 20)", () => {
    const from = "2021-12-05";
    const to = "2026-12-05";
    for (const type of ["newMoon", "fullMoon", "setsuiri", "sq"] as const) {
      const dates = pastEventDates(type, from, to);
      expect(dates.length).toBeGreaterThanOrEqual(55);
      for (let i = 1; i < dates.length; i++) {
        expect(dates[i] > dates[i - 1]).toBe(true);
      }
    }
  });

  it("computes hand-verifiable cumulative % window average across 24 events", () => {
    // Build 600 weekday observations where around each event (every 25 obs),
    // the value is 100 * (1 + 0.01 * offset) for offset in -10..+10.
    const dates = makeWeekdayDates(700, "2023-01-02");
    const values = new Array<number>(dates.length).fill(100);
    const eventDates: string[] = [];

    for (let k = 0; k < 24; k++) {
      const center = 20 + k * 25;
      eventDates.push(dates[center]);
      for (let j = -10; j <= 10; j++) {
        // Half events have +1% per step, half have +3% per step -> mean = +2% per step
        const slope = k % 2 === 0 ? 0.01 : 0.03;
        values[center + j] = 100 * (1 + slope * j);
      }
    }

    const points: DatePoint[] = dates.map((date, i) => ({
      date,
      value: values[i],
    }));

    const avg = eventWindowAverage({ points, eventDates, halfWindow: 10 });
    expect(avg.ok).toBe(true);
    if (!avg.ok) return;

    expect(avg.n).toBe(24);
    expect(avg.points).toHaveLength(21);

    const p0 = avg.points.find((p) => p.offset === 0)!;
    expect(p0.mean).toBeCloseTo(0, 10);
    expect(p0.p25).toBeCloseTo(0, 10);
    expect(p0.p75).toBeCloseTo(0, 10);

    // At offset +5: 12 events are +5%, 12 events are +15% -> mean = +10%, p25 = +5%, p75 = +15%
    const pPlus5 = avg.points.find((p) => p.offset === 5)!;
    expect(pPlus5.mean).toBeCloseTo(10, 8);
    expect(pPlus5.p25).toBeCloseTo(5, 8);
    expect(pPlus5.p75).toBeCloseTo(15, 8);

    // At offset -4: 12 events are -4%, 12 events are -12% -> mean = -8%, p25 = -12%, p75 = -4%
    const pMinus4 = avg.points.find((p) => p.offset === -4)!;
    expect(pMinus4.mean).toBeCloseTo(-8, 8);
    expect(pMinus4.p25).toBeCloseTo(-12, 8);
    expect(pMinus4.p75).toBeCloseTo(-4, 8);
  });

  it("returns { ok: false, n, reason: '例が少ない' } when usable events < 20", () => {
    const dates = makeWeekdayDates(600, "2023-01-02");
    const points: DatePoint[] = dates.map((date) => ({ date, value: 150 }));
    const eventDates = Array.from({ length: 19 }, (_, k) => dates[20 + k * 25]);

    const res = eventWindowAverage({ points, eventDates, halfWindow: 10 });
    expect(res).toEqual({ ok: false, n: 19, reason: "例が少ない" });
  });

  it("anchors event path to todayValue from today's offset (after -10) or from -10 (before -10)", () => {
    // Construct deterministic avg: +1% per business day from offset 0 (so 1 + R(j) = 1.01^j)
    const dates = makeWeekdayDates(700, "2023-01-02");
    const points: DatePoint[] = dates.map((date, i) => ({
      date,
      value: 100 * 1.01 ** i,
    }));
    const eventDates = Array.from({ length: 22 }, (_, k) => dates[20 + k * 25]);
    const avg = eventWindowAverage({ points, eventDates, halfWindow: 10 });
    expect(avg.ok).toBe(true);

    // Case 1: today is -3 business days from event (after -10) -> starts at offset -3
    const anchoredAfter = anchorEventPath({
      avg,
      todayValue: 150,
      todayOffsetFromEvent: -3,
      eventDate: "2026-12-11",
    });
    expect(anchoredAfter).toHaveLength(14); // -3 .. +10
    expect(anchoredAfter[0].offset).toBe(-3);
    expect(anchoredAfter[0].mean).toBeCloseTo(150, 8);
    expect(anchoredAfter[0].p25).toBeCloseTo(150, 8);
    expect(anchoredAfter[0].p75).toBeCloseTo(150, 8);
    // Offset 0 is 3 business days after offset -3: 150 * 1.01^3
    const atEvent = anchoredAfter.find((p) => p.offset === 0)!;
    expect(atEvent.date).toBe("2026-12-11");
    expect(atEvent.mean).toBeCloseTo(150 * 1.01 ** 3, 6);

    // Case 2: today is -15 business days from event (before -10) -> starts at offset -10
    const anchoredBefore = anchorEventPath({
      avg,
      todayValue: 150,
      todayOffsetFromEvent: -15,
      eventDate: "2026-12-25",
    });
    expect(anchoredBefore).toHaveLength(21); // -10 .. +10
    expect(anchoredBefore[0].offset).toBe(-10);
    expect(anchoredBefore[0].mean).toBeCloseTo(150, 8);
    // Offset +10 is 20 business days after -10: 150 * 1.01^20
    const atEnd = anchoredBefore[anchoredBefore.length - 1];
    expect(atEnd.offset).toBe(10);
    expect(atEnd.mean).toBeCloseTo(150 * 1.01 ** 20, 5);
  });
});
