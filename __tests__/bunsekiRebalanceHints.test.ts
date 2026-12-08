import { describe, expect, it } from "vitest";

import {
  REVIEW_DATES_NOTE,
  nextAnomalyMilestones,
  nextReviewDates,
  recentMoveHints,
} from "@/lib/bunseki/rebalanceHints";

function makeDailySeries(
  days: number,
  endDate: string,
  valueFn: (i: number) => number,
) {
  const endMs = Date.parse(`${endDate}T00:00:00Z`);
  const out: { date: string; value: number }[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const dt = new Date(endMs - i * 86_400_000);
    const iso = dt.toISOString().slice(0, 10);
    out.push({ date: iso, value: valueFn(days - 1 - i) });
  }
  return out;
}

describe("rebalanceHints", () => {
  it("computes nextReviewDates for H1 and H2 with non-official-deadline note", () => {
    const h1 = nextReviewDates("2026-04-01");
    expect(h1.nextHalfYear.date).toBe("2026-06-30");
    expect(h1.nextHalfYear.daysUntil).toBe(90);
    expect(h1.nextYearEnd.date).toBe("2026-12-31");
    expect(h1.nextYearEnd.daysUntil).toBe(274);
    expect(h1.note).toBe(REVIEW_DATES_NOTE);
    expect(h1.note).toContain("公的な期限ではありません");

    const h2 = nextReviewDates("2026-12-05");
    expect(h2.nextHalfYear.date).toBe("2026-12-31");
    expect(h2.nextHalfYear.daysUntil).toBe(26);
    expect(h2.nextYearEnd.date).toBe("2026-12-31");
    expect(h2.nextYearEnd.daysUntil).toBe(26);
  });

  it("flags notable moves within top 25% and returns いつもの範囲です otherwise", () => {
    // 1) Sharp recent spike in usdjpy, flat in others
    const usdSpike = makeDailySeries(200, "2026-12-05", (i) =>
      i >= 190 ? 150 + (i - 189) * 1.5 : 150 + Math.sin(i * 0.2) * 0.4,
    );
    const flatRate = makeDailySeries(200, "2026-12-05", (i) =>
      i >= 180 ? 1.0 : 1.0 + Math.sin(i * 0.3) * 0.1,
    );

    const resNotable = recentMoveHints({
      todayJst: "2026-12-05",
      usdjpy: { ok: true, data: usdSpike },
      us10y: { ok: true, data: flatRate },
      jp10y: { ok: true, data: flatRate },
    });

    expect(resNotable.availableCount).toBe(3);
    expect(resNotable.notable.length).toBeGreaterThanOrEqual(1);
    expect(resNotable.notable[0].id).toBe("usdjpy");
    expect(resNotable.notable[0].text).toMatch(
      /^直近20営業日のドル円の動きは、過去5年の中で上位\d+%の大きさ（n=\d+）$/,
    );

    // 2) Quiet recent window across all series -> いつもの範囲です
    const quietSeries = makeDailySeries(200, "2026-12-05", (i) =>
      i >= 170 ? 100 : 100 + Math.sin(i * 0.5) * 5,
    );
    const resQuiet = recentMoveHints({
      todayJst: "2026-12-05",
      usdjpy: { ok: true, data: quietSeries },
      us10y: { ok: true, data: quietSeries },
      jp10y: { ok: true, data: quietSeries },
    });
    expect(resQuiet.notable).toHaveLength(0);
    expect(resQuiet.summaryText).toBe("いつもの範囲です");
  });

  it("returns up to 2 upcoming anomaly milestones sorted by proximity", () => {
    const ms = nextAnomalyMilestones("2026-12-05", 2);
    expect(ms).toHaveLength(2);
    // 2026-12-11 is Major SQ (6 days away)
    expect(ms[0].id).toBe("sq");
    expect(ms[0].label).toBe("メジャーSQ");
    expect(ms[0].date).toBe("2026-12-11");
    expect(ms[0].daysUntil).toBe(6);
    // 2026-12-24 is Year-End Rally start (19 days away)
    expect(ms[1].id).toBe("yearEndRally");
    expect(ms[1].daysUntil).toBe(19);
  });
});
