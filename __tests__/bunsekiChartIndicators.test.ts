import { describe, expect, it } from "vitest";

import { addDays } from "@/lib/bunseki/anomalyRules";
import {
  addBars,
  bbState,
  bollinger,
  indicatorSummary,
  KEY_LEVELS_LABEL,
  keyLevels,
  maRegime,
  mtfAlignment,
  rsi,
  rsiWord,
  sma,
  smaPair,
} from "@/lib/bunseki/chart";
import type { DatePoint } from "@/lib/bunseki/correlation";

function fromValues(
  values: readonly number[],
  start = "2026-01-01",
  tf: "d" | "w" | "m" | "y" = "d",
): DatePoint[] {
  return values.map((value, i) => ({
    date: addBars(start, tf, i),
    value,
  }));
}

describe("bunseki chart indicators", () => {
  describe("sma and smaPair", () => {
    it("computes SMA with leading nulls and handles invalid values", () => {
      expect(sma([10, 20, 30, 40, 50], 3)).toEqual([null, null, 20, 30, 40]);
      expect(sma([10, Number.NaN, 30, 40, 50], 2)).toEqual([
        null,
        null,
        null,
        35,
        45,
      ]);
      expect(sma([1, 2], 5)).toEqual([null, null]);
    });

    it("computes smaPair aligned to close dates", () => {
      const closes = fromValues([10, 20, 30, 40, 50, 60]);
      const pair = smaPair(closes, 2, 4);
      expect(pair).toHaveLength(6);
      expect(pair[0]).toEqual({
        date: "2026-01-01",
        close: 10,
        short: null,
        long: null,
      });
      expect(pair[3]).toEqual({
        date: "2026-01-04",
        close: 40,
        short: 35,
        long: 25,
      });
      expect(pair[5]).toEqual({
        date: "2026-01-06",
        close: 60,
        short: 55,
        long: 45,
      });
    });
  });

  describe("maRegime", () => {
    it("detects upward cross barsAgo and converts unit labels for d/w/m/y", () => {
      // Falling for 15 bars then rising sharply -> short(3) crosses above long(6)
      const vals = [
        100, 98, 96, 94, 92, 90, 88, 86, 84, 82, 80, 82, 86, 92, 100, 108,
      ];
      // Verify exact cross index by hand using smaPair(3, 6)
      const pair = smaPair(fromValues(vals), 3, 6);
      let expectedCrossIdx = -1;
      for (let i = 1; i < pair.length; i++) {
        const prevS = pair[i - 1].short;
        const prevL = pair[i - 1].long;
        const curS = pair[i].short;
        const curL = pair[i].long;
        if (
          prevS !== null &&
          prevL !== null &&
          curS !== null &&
          curL !== null &&
          prevS <= prevL &&
          curS > curL
        ) {
          expectedCrossIdx = i;
        }
      }
      expect(expectedCrossIdx).toBeGreaterThan(0);
      const expectedBarsAgo = vals.length - 1 - expectedCrossIdx;
      expect(expectedBarsAgo).toBeGreaterThanOrEqual(1);
      expect(expectedBarsAgo).toBeLessThanOrEqual(5);

      const daily = maRegime(fromValues(vals, "2026-01-01", "d"), 3, 6, "d");
      expect(daily).not.toBeNull();
      expect(daily!.lastCross).toEqual({
        kind: "up",
        barsAgo: expectedBarsAgo,
      });
      expect(daily!.text).toBe(
        `局面が上向きに切り替わった（${expectedBarsAgo}日前）`,
      );

      const weekly = maRegime(fromValues(vals, "2025-01-06", "w"), 3, 6, "w");
      expect(weekly!.text).toBe(
        `局面が上向きに切り替わった（${expectedBarsAgo}週前）`,
      );

      const monthly = maRegime(fromValues(vals, "2024-01-31", "m"), 3, 6, "m");
      expect(monthly!.text).toBe(
        `局面が上向きに切り替わった（${expectedBarsAgo}か月前）`,
      );

      const yearly = maRegime(fromValues(vals, "2010-12-31", "y"), 3, 6, "y");
      expect(yearly!.text).toBe(
        `局面が上向きに切り替わった（${expectedBarsAgo}年前）`,
      );
    });

    it("reports sustained upward, downward, and flat (bottom 30% slope) regimes", () => {
      // Sustained uptrend (accelerating)
      const upVals = Array.from({ length: 60 }, (_, i) => 100 + i * 2);
      const up = maRegime(fromValues(upVals), 5, 20, "d");
      expect(up).not.toBeNull();
      expect(up!.direction).toBe("上向き");
      expect(up!.lastCross).toBeNull();
      expect(up!.text).toBe("上向きが続いている");

      // Sustained downtrend
      const downVals = Array.from({ length: 60 }, (_, i) => 300 - i * 2);
      const down = maRegime(fromValues(downVals), 5, 20, "d");
      expect(down).not.toBeNull();
      expect(down!.direction).toBe("下向き");
      expect(down!.text).toBe("下向きが続いている");

      // Strong rise then tiny slope -> long-MA slope falls into bottom 30% -> 横ばい
      const flatVals = Array.from({ length: 70 }, (_, i) =>
        i < 45 ? 100 + i * 3 : 235 + (i - 45) * 0.02,
      );
      const flat = maRegime(fromValues(flatVals), 5, 20, "d");
      expect(flat).not.toBeNull();
      expect(flat!.direction).toBe("横ばい");
      expect(flat!.text).toBe("横ばい");
    });

    it("returns null when series is shorter than long period", () => {
      expect(maRegime(fromValues([100, 101, 102]), 5, 20, "d")).toBeNull();
    });
  });

  describe("bollinger and bbState", () => {
    it("produces zero width for constant series and classifies state as 内", () => {
      const closes = fromValues(Array.from({ length: 25 }, () => 150));
      const bb = bollinger(closes, 20, 2);
      const last = bb[bb.length - 1];
      expect(last.mid).toBe(150);
      expect(last.sd).toBe(0);
      expect(last.upper).toBe(150);
      expect(last.lower).toBe(150);
      expect(last.percentB).toBeNull();

      const state = bbState(closes, 20, 2);
      expect(state).not.toBeNull();
      expect(state!.state).toBe("内");
      expect(state!.text).toBe("普段の幅の内");
    });

    it("matches exact population standard deviation hand calculation", () => {
      // [2, 4, 4, 4, 5, 5, 7, 9]: mean = 5, pop variance = 32/8 = 4, pop sd = 2
      // With k = 2: upper = 9, lower = 1
      const closes = fromValues([2, 4, 4, 4, 5, 5, 7, 9]);
      const bb = bollinger(closes, 8, 2);
      expect(bb[6].mid).toBeNull();
      expect(bb[7].mid).toBeCloseTo(5, 10);
      expect(bb[7].sd).toBeCloseTo(2, 10);
      expect(bb[7].upper).toBeCloseTo(9, 10);
      expect(bb[7].lower).toBeCloseTo(1, 10);
      expect(bb[7].percentB).toBeCloseTo(1, 10);
    });

    it("classifies 上の外 and 下の外 accurately", () => {
      // 19 stable bars around 100, then a sharp spike to 120 -> close > upper
      const base = Array.from(
        { length: 19 },
        (_, i) => 100 + (i % 2 === 0 ? 0.5 : -0.5),
      );
      const upState = bbState(fromValues([...base, 120]), 20, 2);
      expect(upState).not.toBeNull();
      expect(upState!.state).toBe("上の外");
      expect(upState!.text).toBe("普段の幅の上の外");

      const downState = bbState(fromValues([...base, 80]), 20, 2);
      expect(downState).not.toBeNull();
      expect(downState!.state).toBe("下の外");
      expect(downState!.text).toBe("普段の幅の下の外");
    });
  });

  describe("rsi and rsiWord", () => {
    it("returns 100 for all-up, 0 for all-down, 50 for flat, and stays in [0, 100]", () => {
      const up = rsi(fromValues(Array.from({ length: 20 }, (_, i) => 100 + i)));
      expect(up[13].value).toBeNull();
      expect(up[14].value).toBe(100);
      expect(up[19].value).toBe(100);

      const down = rsi(
        fromValues(Array.from({ length: 20 }, (_, i) => 200 - i)),
      );
      expect(down[14].value).toBe(0);
      expect(down[19].value).toBe(0);

      const flat = rsi(fromValues(Array.from({ length: 20 }, () => 100)));
      expect(flat[14].value).toBe(50);

      for (const pt of [...up, ...down, ...flat]) {
        if (pt.value !== null) {
          expect(pt.value).toBeGreaterThanOrEqual(0);
          expect(pt.value).toBeLessThanOrEqual(100);
        }
      }
    });

    it("matches hand-calculated Wilder smoothing values", () => {
      // n = 3, closes = [10, 12, 11, 14, 13]
      // diffs = [+2, -1, +3, -1]
      // i = 3: avgGain = 5/3, avgLoss = 1/3 -> RS = 5 -> RSI = 100 - 100/6 = 83.333333...
      // i = 4: avgGain = (5/3*2 + 0)/3 = 10/9, avgLoss = (1/3*2 + 1)/3 = 5/9 -> RS = 2 -> RSI = 66.666666...
      const series = rsi(fromValues([10, 12, 11, 14, 13]), 3);
      expect(series[0].value).toBeNull();
      expect(series[2].value).toBeNull();
      expect(series[3].value).toBeCloseTo(100 - 100 / 6, 8);
      expect(series[4].value).toBeCloseTo(100 - 100 / 3, 8);
    });

    it("classifies rsiWord boundaries accurately", () => {
      expect(rsiWord(70)).toBe("上に偏っている");
      expect(rsiWord(85)).toBe("上に偏っている");
      expect(rsiWord(69.99)).toBe("偏りなし");
      expect(rsiWord(50)).toBe("偏りなし");
      expect(rsiWord(30.01)).toBe("偏りなし");
      expect(rsiWord(30)).toBe("下に偏っている");
      expect(rsiWord(12)).toBe("下に偏っている");
    });
  });

  describe("keyLevels", () => {
    it("clusters swing highs and lows into top 2 levels with touch counts and kinds", () => {
      expect(KEY_LEVELS_LABEL).toBe("過去によく止まった水準");
      // Build clear triangle waves with window=2:
      // 3 peaks near 110 (110.0, 110.4, 109.8), 2 troughs near 90 (90.0, 90.3), and 1 isolated peak at 125
      const vals = [
        100, 104, 110.0, 104, 96, 90.0, 96, 104, 110.4, 104, 96, 90.3, 96, 104,
        109.8, 104, 100, 112, 125.0, 112, 100, 100,
      ];
      const levels = keyLevels(fromValues(vals), {
        window: 2,
        tolerancePct: 1.0,
        top: 2,
        minTouches: 2,
        kind: "pct",
      });

      expect(levels).toHaveLength(2);
      expect(levels[0].touches).toBe(3);
      expect(levels[0].kind).toBe("山");
      expect(levels[0].level).toBeCloseTo((110.0 + 110.4 + 109.8) / 3, 6);

      expect(levels[1].touches).toBe(2);
      expect(levels[1].kind).toBe("谷");
      expect(levels[1].level).toBeCloseTo((90.0 + 90.3) / 2, 6);
    });

    it("labels mixed swing high/low clusters as 山と谷 and supports diff tolerance", () => {
      // First a peak around 0.0 (from -2), then a rise to +2 and a trough around 0.05
      const vals = [
        -2.0, -1.0, 0.0, -1.0, -2.0, -1.0, 1.0, 2.0, 1.0, 0.05, 1.0, 2.0, 1.0,
      ];
      const levels = keyLevels(fromValues(vals), {
        window: 2,
        tolerancePct: 5.0, // 5% of range (4.0) = 0.20
        top: 2,
        minTouches: 2,
        kind: "diff",
      });

      const roleReversal = levels.find((l) => l.kind === "山と谷");
      expect(roleReversal).toBeDefined();
      expect(roleReversal!.touches).toBe(2);
      expect(roleReversal!.level).toBeCloseTo(0.025, 6);
    });
  });

  describe("mtfAlignment", () => {
    it("handles all 3 alignment patterns plus missing monthly timeframe", () => {
      expect(
        mtfAlignment({
          daily: "上向き",
          weekly: "上向き",
          monthly: "上向き",
        }),
      ).toEqual({
        state: "aligned-up",
        text: "足並みがそろって上向き",
        usedTfs: ["d", "w", "m"],
      });

      expect(
        mtfAlignment({
          daily: "下向き",
          weekly: "下向き",
          monthly: "下向き",
        }),
      ).toEqual({
        state: "aligned-down",
        text: "足並みがそろって下向き",
        usedTfs: ["d", "w", "m"],
      });

      expect(
        mtfAlignment({
          daily: "上向き",
          weekly: "下向き",
          monthly: "上向き",
        }),
      ).toEqual({
        state: "mixed",
        text: "足によって向きが分かれている",
        usedTfs: ["d", "w", "m"],
      });

      // Missing monthly
      expect(
        mtfAlignment({
          daily: "上向き",
          weekly: "上向き",
          monthly: null,
        }),
      ).toEqual({
        state: "aligned-up",
        text: "足並みがそろって上向き（日・週のみ）",
        usedTfs: ["d", "w"],
      });

      expect(
        mtfAlignment({
          daily: "上向き",
          weekly: "横ばい",
          monthly: null,
        }),
      ).toEqual({
        state: "mixed",
        text: "足によって向きが分かれている（日・週のみ）",
        usedTfs: ["d", "w"],
      });

      // Fewer than 2 available -> null
      expect(mtfAlignment({ daily: "上向き" })).toBeNull();
    });
  });

  describe("indicatorSummary", () => {
    it("applies shortWord priority: recent MA cross > BB outside > RSI bias > null", () => {
      // 1. Recent MA cross (up) takes highest priority
      const crossVals = [
        ...Array.from({ length: 25 }, (_, i) => 120 - i),
        ...Array.from({ length: 7 }, (_, i) => 96 + i * 6),
      ];
      const crossSummary = indicatorSummary(fromValues(crossVals), "d", "pct");
      expect(crossSummary.regime?.lastCross?.kind).toBe("up");
      expect(crossSummary.regime?.lastCross?.barsAgo).toBeLessThanOrEqual(5);
      expect(crossSummary.shortWord).toBe("上向きに切替");

      // 2. BB outside without recent MA cross -> 帯の上の外
      const bbVals = [
        ...Array.from({ length: 40 }, (_, i) => 100 + i * 0.5),
        140, // sharp jump outside upper band while MA has been upward the whole time
      ];
      const bbSummary = indicatorSummary(fromValues(bbVals), "d", "pct");
      expect(bbSummary.regime?.lastCross).toBeNull();
      expect(bbSummary.bb?.state).toBe("上の外");
      expect(bbSummary.shortWord).toBe("帯の上の外");

      // 3. Steady rise inside BB with high RSI (>=70) and no MA cross -> 上に偏り
      const rsiVals = Array.from({ length: 40 }, (_, i) => 100 + i * 1.0);
      const rsiSummary = indicatorSummary(fromValues(rsiVals), "d", "pct");
      expect(rsiSummary.regime?.lastCross).toBeNull();
      expect(rsiSummary.bb?.state).toBe("内");
      expect(rsiSummary.rsi?.word).toBe("上に偏っている");
      expect(rsiSummary.shortWord).toBe("上に偏り");

      // 4. Flat constant series -> no cross, BB inside, RSI=50 -> shortWord null
      const flatVals = Array.from({ length: 30 }, () => 100);
      const flatSummary = indicatorSummary(
        flatVals.map((v, i) => ({ date: addDays("2026-01-01", i), value: v })),
        "d",
        "pct",
      );
      expect(flatSummary.shortWord).toBeNull();
    });
  });
});
