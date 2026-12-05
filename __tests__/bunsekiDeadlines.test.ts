import { describe, expect, it } from "vitest";

import {
  DEADLINES_CHECKED_AT,
  NOT_SHOWN_DEADLINES,
  VERIFIED_DEADLINES,
  nextDeadlineLine,
} from "@/lib/bunseki/deadlines";

describe("deadlines", () => {
  it("reports upcoming, open, and closed statuses for FY2026 income tax filing", () => {
    // 2026-12-05 -> 73 days until 2027-02-16
    const before = nextDeadlineLine("2026-12-05");
    expect(before.status).toBe("upcoming");
    expect(before.daysToStart).toBe(73);
    expect(before.text).toBe(
      "確定申告（令和8年分）：2027/2/16（火）受付開始まであと73日、期限は3/15（月）",
    );

    // 2027-02-16 -> open, 27 days until 2027-03-15
    const openingDay = nextDeadlineLine("2027-02-16");
    expect(openingDay.status).toBe("open");
    expect(openingDay.daysToStart).toBe(0);
    expect(openingDay.daysToEnd).toBe(27);
    expect(openingDay.text).toContain("受付中");
    expect(openingDay.text).toContain("あと27日");

    // 2027-03-15 -> open, final day
    const lastDay = nextDeadlineLine("2027-03-15");
    expect(lastDay.status).toBe("open");
    expect(lastDay.daysToEnd).toBe(0);
    expect(lastDay.text).toContain("受付中");
    expect(lastDay.text).toContain("本日");

    // 2027-03-16 -> closed
    const after = nextDeadlineLine("2027-03-16");
    expect(after.status).toBe("closed");
    expect(after.daysToEnd).toBe(-1);
    expect(after.text).toContain("終了");
  });

  it("records checkedAt and official https sources for verified and not-shown deadlines", () => {
    expect(DEADLINES_CHECKED_AT).toBe("2026-12-05");
    expect(VERIFIED_DEADLINES).toHaveLength(1);
    expect(VERIFIED_DEADLINES[0].checkedAt).toBe("2026-12-05");
    expect(VERIFIED_DEADLINES[0].sources).toHaveLength(3);
    for (const s of VERIFIED_DEADLINES[0].sources) {
      expect(s.url.startsWith("https://www.nta.go.jp/")).toBe(true);
    }

    expect(NOT_SHOWN_DEADLINES).toHaveLength(3);
    const names = NOT_SHOWN_DEADLINES.map((d) => d.name).join(" ");
    expect(names).toContain("ふるさと納税");
    expect(names).toContain("NISA");
    expect(names).toContain("iDeCo");
    for (const item of NOT_SHOWN_DEADLINES) {
      expect(item.checkedAt).toBe("2026-12-05");
      expect(item.sources.length).toBeGreaterThanOrEqual(1);
      expect(item.sources[0].url.startsWith("https://")).toBe(true);
      expect(item.reasonNotShown).toContain("日付は出していません");
    }
  });
});
