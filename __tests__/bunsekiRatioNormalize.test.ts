import { describe, expect, it } from "vitest";
import type { DatePoint } from "@/lib/bunseki/correlation";
import {
  drawdownEpisodes,
  expandingPercentile,
  longRunPercentile,
  rollingZScore,
  zScoreSeries,
} from "@/lib/bunseki/ratio/normalize";

const pts = (values: number[]): DatePoint[] =>
  values.map((value, i) => ({
    date: `2020-${String(Math.floor(i / 28) + 1).padStart(2, "0")}-${String((i % 28) + 1).padStart(2, "0")}`,
    value,
  }));

describe("zScoreSeries", () => {
  it("has mean 0 and population sd 1", () => {
    const z = zScoreSeries(pts([2, 4, 4, 4, 5, 5, 7, 9]));
    // 平均 5、母標準偏差 2 の定番の例
    expect(z.map((p) => p.value)).toEqual([-1.5, -0.5, -0.5, -0.5, 0, 0, 1, 2]);
  });

  it("returns zeros for a constant series", () => {
    expect(zScoreSeries(pts([3, 3, 3])).map((p) => p.value)).toEqual([0, 0, 0]);
  });

  it("drops non-finite values and sorts by date", () => {
    const z = zScoreSeries([
      { date: "2020-01-03", value: 3 },
      { date: "2020-01-01", value: 1 },
      { date: "2020-01-02", value: Number.NaN },
    ]);
    expect(z.map((p) => p.date)).toEqual(["2020-01-01", "2020-01-03"]);
    expect(z.map((p) => p.value)).toEqual([-1, 1]);
  });
});

describe("rollingZScore", () => {
  it("scores the last point against its own trailing window", () => {
    const r = rollingZScore(pts([100, 1, 2, 3]), 3);
    expect(r[0].value).toBeNull();
    expect(r[1].value).toBeNull();
    // 窓 [1,2,3] の最後: (3-2)/sqrt(2/3)
    expect(r[3].value).toBeCloseTo(1 / Math.sqrt(2 / 3), 12);
  });

  it("is null for a flat window and for invalid window sizes", () => {
    expect(rollingZScore(pts([5, 5, 5]), 3)[2].value).toBeNull();
    expect(
      rollingZScore(pts([1, 2, 3]), 1).every((p) => p.value === null),
    ).toBe(true);
  });
});

describe("longRunPercentile", () => {
  const series = pts([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);

  it("locates the latest value within the whole history", () => {
    const r = longRunPercentile(series);
    expect(r).not.toBeNull();
    expect(r?.value).toBe(12);
    expect(r?.n).toBe(12);
    expect(r?.percentile).toBeCloseTo((11.5 / 12) * 100, 12);
    expect(r?.min).toBe(1);
    expect(r?.max).toBe(12);
    expect(r?.median).toBe(6.5);
  });

  it("ignores points after asOf", () => {
    const r = longRunPercentile(series, series[9].date);
    expect(r?.value).toBe(10);
    expect(r?.n).toBe(10);
    expect(r?.percentile).toBe(95);
  });

  it("returns null with fewer than 10 points", () => {
    expect(longRunPercentile(series.slice(0, 9))).toBeNull();
    expect(longRunPercentile([])).toBeNull();
  });
});

describe("expandingPercentile", () => {
  it("uses only values known at each point", () => {
    const vals = [5, 4, 3, 2, 1, 6, 7, 8, 9, 10, 0];
    const r = expandingPercentile(pts(vals));
    expect(r.slice(0, 9).every((p) => p.value === null)).toBe(true);
    // 10 点目（10）はそれまでの最大
    expect(r[9].value).toBe(95);
    // 11 点目（0）はそれまでの最小。後の値で 10 点目が書き換わらない
    expect(r[10].value).toBeCloseTo((0.5 / 11) * 100, 12);
    expect(r[9].value).toBe(95);
  });
});

describe("drawdownEpisodes", () => {
  it("splits peak → trough → recovery and reports the recovery date", () => {
    const s = pts([100, 80, 60, 90, 101, 95]);
    const eps = drawdownEpisodes(s, { minDrop: 10 });
    expect(eps).toHaveLength(1);
    expect(eps[0]).toMatchObject({
      peakValue: 100,
      troughValue: 60,
      drop: -40,
      recoveredDate: s[4].date,
      recoveryRate: 1,
    });
  });

  it("reports the partial recovery rate of an open drawdown", () => {
    const s = pts([100, 50, 75]);
    const [ep] = drawdownEpisodes(s);
    expect(ep.recoveredDate).toBeNull();
    expect(ep.recoveryRate).toBe(0.5);
    expect(ep.lastValue).toBe(75);
  });

  it("skips drops shallower than minDrop", () => {
    expect(
      drawdownEpisodes(pts([100, 95, 101, 50]), { minDrop: 10 }),
    ).toHaveLength(1);
  });

  it("treats equal-to-peak as recovered", () => {
    const [ep] = drawdownEpisodes(pts([10, 5, 10]), { minDrop: 0 });
    expect(ep.recoveredDate).not.toBeNull();
  });

  it("diff mode works for series that cross zero", () => {
    const [ep] = drawdownEpisodes(pts([2, -3, 0]), { kind: "diff" });
    expect(ep.drop).toBe(-5);
    expect(ep.recoveryRate).toBeCloseTo(3 / 5, 12);
  });

  it("pct mode skips non-positive peaks instead of dividing by them", () => {
    expect(drawdownEpisodes(pts([0, -5, -1]), { minDrop: 0 })).toEqual([]);
  });

  it("returns no episodes for a monotone rise or too-short input", () => {
    expect(drawdownEpisodes(pts([1, 2, 3]))).toEqual([]);
    expect(drawdownEpisodes(pts([1]))).toEqual([]);
  });
});
