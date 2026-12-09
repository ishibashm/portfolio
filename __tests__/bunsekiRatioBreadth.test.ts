import { describe, expect, it } from "vitest";
import type { DatePoint } from "@/lib/bunseki/correlation";
import {
  advanceDeclineLine,
  advanceDeclineRatio,
  advanceShare,
  breadthFromSeries,
  upShareRatio,
  type BreadthCount,
} from "@/lib/bunseki/ratio/breadth";

const c = (date: string, advances: number, declines: number, unchanged = 0) =>
  ({ date, advances, declines, unchanged }) satisfies BreadthCount;

const pts = (values: number[], start = 1): DatePoint[] =>
  values.map((value, i) => ({
    date: `2026-01-${String(start + i).padStart(2, "0")}`,
    value,
  }));

describe("advanceDeclineRatio", () => {
  it("sums advances and declines over the trailing n periods", () => {
    const counts = [
      c("d1", 10, 5),
      c("d2", 6, 6),
      c("d3", 2, 8),
      c("d4", 9, 1),
    ];
    const r = advanceDeclineRatio(counts, 2);
    expect(r.map((p) => p.value)).toEqual([
      null,
      ((10 + 6) / (5 + 6)) * 100,
      ((6 + 2) / (6 + 8)) * 100,
      ((2 + 9) / (8 + 1)) * 100,
    ]);
  });

  it("returns null when the window has no declines instead of Infinity", () => {
    const r = advanceDeclineRatio([c("d1", 3, 0), c("d2", 4, 0)], 2);
    expect(r[1].value).toBeNull();
  });

  it("is 100 when advances equal declines", () => {
    const r = advanceDeclineRatio([c("d1", 4, 4)], 1);
    expect(r[0].value).toBe(100);
  });

  it("sorts input by date before windowing", () => {
    const a = advanceDeclineRatio([c("d2", 1, 1), c("d1", 3, 1)], 1);
    expect(a.map((p) => p.date)).toEqual(["d1", "d2"]);
    expect(a[0].value).toBe(300);
  });

  it("returns all nulls for an invalid window", () => {
    expect(advanceDeclineRatio([c("d1", 1, 1)], 0)[0].value).toBeNull();
    expect(advanceDeclineRatio([c("d1", 1, 1)], 1.5)[0].value).toBeNull();
  });

  it("matches a brute-force window sum on a long random-ish input", () => {
    const counts: BreadthCount[] = [];
    let seed = 7;
    for (let i = 0; i < 300; i++) {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      const a = seed % 50;
      seed = (seed * 1103515245 + 12345) % 2147483648;
      const d = (seed % 50) + 1;
      counts.push(c(`k${String(i).padStart(4, "0")}`, a, d));
    }
    const n = 25;
    const got = advanceDeclineRatio(counts, n);
    for (let i = n - 1; i < counts.length; i++) {
      const w = counts.slice(i - n + 1, i + 1);
      const adv = w.reduce((s, x) => s + x.advances, 0);
      const dec = w.reduce((s, x) => s + x.declines, 0);
      expect(got[i].value).toBeCloseTo((adv / dec) * 100, 9);
    }
  });
});

describe("advanceDeclineLine", () => {
  it("accumulates advances minus declines", () => {
    const line = advanceDeclineLine([
      c("d1", 5, 2),
      c("d2", 1, 4),
      c("d3", 3, 3),
    ]);
    expect(line.map((p) => p.value)).toEqual([3, 0, 0]);
  });
});

describe("advanceShare", () => {
  it("counts unchanged in the denominator and nulls empty periods", () => {
    const s = advanceShare([c("d1", 1, 1, 2), c("d2", 0, 0, 0)]);
    expect(s[0].value).toBe(25);
    expect(s[1].value).toBeNull();
  });
});

describe("breadthFromSeries", () => {
  it("collapses daily series to month-end and votes once per series per month", () => {
    const up: DatePoint[] = [
      { date: "2026-01-05", value: 1 },
      { date: "2026-01-31", value: 2 },
      { date: "2026-02-10", value: 0 }, // 月中の下げは数えない
      { date: "2026-02-27", value: 3 },
    ];
    const down: DatePoint[] = [
      { date: "2026-01-31", value: 10 },
      { date: "2026-02-28", value: 9 },
    ];
    const flat: DatePoint[] = [
      { date: "2026-01-31", value: 5 },
      { date: "2026-02-28", value: 5 },
    ];
    expect(breadthFromSeries([up, down, flat])).toEqual([
      { date: "2026-02", advances: 1, declines: 1, unchanged: 1 },
    ]);
  });

  it("gives a skipped-period series one vote in the period it reappears", () => {
    const quarterly: DatePoint[] = [
      { date: "2026-03-31", value: 1 },
      { date: "2026-06-30", value: 2 },
    ];
    const r = breadthFromSeries([quarterly]);
    expect(r).toEqual([
      { date: "2026-06", advances: 1, declines: 0, unchanged: 0 },
    ]);
  });

  it("treats changes within epsilon as unchanged", () => {
    const s = pts([1, 1.05, 2]);
    const r = breadthFromSeries([s], { period: "day", epsilon: 0.1 });
    expect(r.map((x) => [x.advances, x.unchanged])).toEqual([
      [0, 1],
      [1, 0],
    ]);
  });

  it("ignores non-finite values", () => {
    const s: DatePoint[] = [
      { date: "2026-01-01", value: 1 },
      { date: "2026-01-02", value: Number.NaN },
      { date: "2026-01-03", value: 0 },
    ];
    expect(breadthFromSeries([s], { period: "day" })).toEqual([
      { date: "2026-01-03", advances: 0, declines: 1, unchanged: 0 },
    ]);
  });
});

describe("upShareRatio", () => {
  it("magnitude: gains over gains plus losses in the window", () => {
    // 変化: +2, -1, +1, -2
    const r = upShareRatio(pts([10, 12, 11, 12, 10]), 2);
    expect(r.map((p) => p.value)).toEqual([
      null,
      null,
      (2 / 3) * 100,
      50,
      (1 / 3) * 100,
    ]);
  });

  it("count: number of up moves over up plus down moves", () => {
    const r = upShareRatio(pts([10, 12, 11, 12, 10]), 4, "count");
    expect(r[4].value).toBe(50);
  });

  it("is null for a window with no movement, even after large moves left the window", () => {
    const r = upShareRatio(pts([0, 0.1, 0.3, 0.3, 0.3]), 2);
    expect(r[4].value).toBeNull();
  });

  it("is 100 for a strictly rising series and 0 for a strictly falling one", () => {
    expect(upShareRatio(pts([1, 2, 3, 4]), 3)[3].value).toBe(100);
    expect(upShareRatio(pts([4, 3, 2, 1]), 3)[3].value).toBe(0);
  });

  it("returns nulls when the series is not longer than the window", () => {
    expect(upShareRatio(pts([1, 2, 3]), 3).every((p) => p.value === null)).toBe(
      true,
    );
  });
});
