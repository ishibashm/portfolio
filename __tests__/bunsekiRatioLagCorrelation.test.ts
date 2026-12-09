import { describe, expect, it } from "vitest";
import { pearson, type DatePoint } from "@/lib/bunseki/correlation";
import {
  lagCorrelation,
  shiftPeriodKey,
  toPeriodValues,
} from "@/lib/bunseki/ratio";

/** 2000-01 から始まる月末の系列 */
const monthly = (values: number[], startIdx = 2000 * 12): DatePoint[] =>
  values.map((value, i) => {
    const idx = startIdx + i;
    const y = Math.floor(idx / 12);
    const m = (idx % 12) + 1;
    return { date: `${y}-${String(m).padStart(2, "0")}-28`, value };
  });

/** 決まった種から作る、でこぼこのある値 */
function noise(n: number, seed: number): number[] {
  const out: number[] = [];
  let s = seed;
  for (let i = 0; i < n; i++) {
    s = (s * 1103515245 + 12345) % 2147483648;
    out.push((s / 2147483648) * 2 - 1);
  }
  return out;
}

describe("shiftPeriodKey", () => {
  it("shifts months across year boundaries in both directions", () => {
    expect(shiftPeriodKey("2025-11", 3, "month")).toBe("2026-02");
    expect(shiftPeriodKey("2026-01", -1, "month")).toBe("2025-12");
    expect(shiftPeriodKey("2026-01", -13, "month")).toBe("2024-12");
  });

  it("shifts calendar days including leap days", () => {
    expect(shiftPeriodKey("2024-02-28", 1, "day")).toBe("2024-02-29");
    expect(shiftPeriodKey("2024-03-01", -1, "day")).toBe("2024-02-29");
  });
});

describe("toPeriodValues", () => {
  it("collapses to period-end and diffs against the previous available period", () => {
    const s: DatePoint[] = [
      { date: "2026-01-05", value: 1 },
      { date: "2026-01-30", value: 2 },
      { date: "2026-03-31", value: 5 },
    ];
    expect(Object.fromEntries(toPeriodValues(s, "month", "level"))).toEqual({
      "2026-01": 2,
      "2026-03": 5,
    });
    expect(Object.fromEntries(toPeriodValues(s, "month", "diff"))).toEqual({
      "2026-03": 3,
    });
    expect(Object.fromEntries(toPeriodValues(s, "month", "pct"))).toEqual({
      "2026-03": 150,
    });
  });

  it("drops pct changes from a zero base", () => {
    const s = monthly([0, 1, 2]);
    expect(Array.from(toPeriodValues(s, "month", "pct").values())).toEqual([
      100,
    ]);
  });
});

describe("lagCorrelation", () => {
  it("finds the lag at which b repeats a (b = a shifted 3 months later)", () => {
    const base = noise(80, 11);
    const a = monthly(base);
    // b の t+3 期 = a の t 期
    const b = monthly([...noise(3, 99), ...base.slice(0, 77)]);
    const res = lagCorrelation(a, b, { maxLag: 6, transform: "level" });
    expect(res.strongest?.lag).toBe(3);
    expect(res.strongest?.r).toBeCloseTo(1, 12);
    expect(res.cells.map((c) => c.lag)).toEqual([
      -6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6,
    ]);
  });

  it("matches pearson on the manually aligned pairs", () => {
    const a = monthly(noise(40, 3));
    const b = monthly(noise(40, 5));
    const res = lagCorrelation(a, b, { maxLag: 2, transform: "level" });
    const lag2 = res.cells.find((c) => c.lag === 2);
    const xs = a.slice(0, 38).map((p) => p.value);
    const ys = b.slice(2).map((p) => p.value);
    expect(lag2?.n).toBe(38);
    expect(lag2?.r).toBeCloseTo(pearson(xs, ys) as number, 12);
  });

  it("withholds r when fewer than minN pairs overlap", () => {
    const a = monthly(noise(10, 1));
    const b = monthly(noise(10, 2));
    const res = lagCorrelation(a, b, { maxLag: 0, minN: 12 });
    expect(res.cells[0].r).toBeNull();
    expect(res.cells[0].q).toBeNull();
    expect(res.strongest).toBeNull();
  });

  it("BH-adjusts across all lags so q is never below p", () => {
    const a = monthly(noise(60, 21));
    const b = monthly(noise(60, 22));
    const res = lagCorrelation(a, b, { maxLag: 6 });
    for (const c of res.cells) {
      if (c.p === null) continue;
      expect(c.q).not.toBeNull();
      expect(c.q as number).toBeGreaterThanOrEqual(c.p - 1e-15);
      expect(c.significant).toBe((c.q as number) <= 0.05);
    }
  });

  it("defaults to correlating changes, so two unrelated upward trends do not look linked", () => {
    const trendA = monthly(noise(60, 31).map((e, i) => i + e * 0.5));
    const trendB = monthly(noise(60, 32).map((e, i) => 2 * i + e * 0.5));
    const levels = lagCorrelation(trendA, trendB, {
      maxLag: 0,
      transform: "level",
    });
    const diffs = lagCorrelation(trendA, trendB, { maxLag: 0 });
    expect(levels.cells[0].r as number).toBeGreaterThan(0.95);
    expect(Math.abs(diffs.cells[0].r as number)).toBeLessThan(0.5);
    expect(diffs.transform).toBe("diff");
  });

  it("aligns a daily series with a monthly one by month-end", () => {
    const daily: DatePoint[] = [];
    const monthlyPts: DatePoint[] = [];
    const vals = noise(30, 41);
    vals.forEach((v, i) => {
      const y = 2010 + Math.floor(i / 12);
      const m = String((i % 12) + 1).padStart(2, "0");
      daily.push({ date: `${y}-${m}-01`, value: 999 }); // 月初の値は畳むと消える
      daily.push({ date: `${y}-${m}-20`, value: v });
      monthlyPts.push({ date: `${y}-${m}-01`, value: v * 2 });
    });
    const res = lagCorrelation(daily, monthlyPts, {
      maxLag: 0,
      transform: "level",
    });
    expect(res.cells[0].n).toBe(30);
    expect(res.cells[0].r).toBeCloseTo(1, 12);
  });
});
