import { describe, expect, it } from "vitest";

import { addDays } from "@/lib/bunseki/anomalyRules";
import type { DatePoint } from "@/lib/bunseki/correlation";
import {
  positionWord,
  regimeWords,
  sma,
  smaSlopeWord,
  volatilityWord,
} from "@/lib/bunseki/hero/stats";

function makeDailyPoints(
  count: number,
  startDate: string,
  fn: (i: number) => number,
): DatePoint[] {
  return Array.from({ length: count }, (_, i) => ({
    date: addDays(startDate, i),
    value: fn(i),
  }));
}

describe("bunseki hero stats", () => {
  describe("positionWord", () => {
    it("returns null when sample has fewer than 10 finite values", () => {
      expect(positionWord(5, [1, 2, 3, 4, 5, 6, 7, 8, 9])).toBeNull();
      expect(
        positionWord(5, [1, 2, 3, 4, 5, 6, 7, 8, 9, Number.NaN]),
      ).toBeNull();
      expect(
        positionWord(Number.NaN, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]),
      ).toBeNull();
    });

    it("classifies 20 and 80 percentile boundaries accurately", () => {
      // 100 distinct values: 1..100
      // percentileOf(v) for integer v not in sample:
      // v = 20.5 -> below=20, equal=0 -> 20% -> "低い方"
      // v = 20.9 -> below=20 -> 20% -> "低い方"
      // v = 21.5 -> below=21 -> 21% -> "いつもの範囲"
      // v = 79.5 -> below=79 -> 79% -> "いつもの範囲"
      // v = 80.5 -> below=80 -> 80% -> "高い方"
      const sample = Array.from({ length: 100 }, (_, i) => i + 1);

      const lowExact = positionWord(20.5, sample);
      expect(lowExact).not.toBeNull();
      expect(lowExact!.percentile).toBe(20);
      expect(lowExact!.word).toBe("低い方");
      expect(lowExact!.n).toBe(100);

      const midLow = positionWord(21.5, sample);
      expect(midLow!.percentile).toBe(21);
      expect(midLow!.word).toBe("いつもの範囲");

      const midHigh = positionWord(79.5, sample);
      expect(midHigh!.percentile).toBe(79);
      expect(midHigh!.word).toBe("いつもの範囲");

      const highExact = positionWord(80.5, sample);
      expect(highExact!.percentile).toBe(80);
      expect(highExact!.word).toBe("高い方");
    });
  });

  describe("sma", () => {
    it("computes simple moving average over n observations", () => {
      const pts = makeDailyPoints(5, "2026-01-01", (i) => (i + 1) * 10);
      const res = sma(pts, 3);
      expect(res).toEqual([
        { date: "2026-01-03", value: 20 },
        { date: "2026-01-04", value: 30 },
        { date: "2026-01-05", value: 40 },
      ]);
    });
  });

  describe("smaSlopeWord", () => {
    it("detects 上向き, 下向き, and 横ばい on artificial data", () => {
      // 上向き: accelerating upward trend so latest diff is large and positive
      const upPts = makeDailyPoints(
        80,
        "2026-01-01",
        (i) => 100 + i * i * 0.05,
      );
      const up = smaSlopeWord(upPts, 20, 5);
      expect(up).not.toBeNull();
      expect(up!.word).toBe("上向き");
      expect(up!.diff).toBeGreaterThan(0);

      // 下向き: accelerating downward trend so latest diff is large and negative
      const downPts = makeDailyPoints(
        80,
        "2026-01-01",
        (i) => 500 - i * i * 0.05,
      );
      const down = smaSlopeWord(downPts, 20, 5);
      expect(down).not.toBeNull();
      expect(down!.word).toBe("下向き");
      expect(down!.diff).toBeLessThan(0);

      // 横ばい: strong moves earlier, then flat at the end -> small |diff| (<= 20th percentile)
      const flatPts = makeDailyPoints(80, "2026-01-01", (i) =>
        i < 55 ? 100 + i * 2 : 210,
      );
      const flat = smaSlopeWord(flatPts, 20, 5);
      expect(flat).not.toBeNull();
      expect(flat!.word).toBe("横ばい");
      expect(flat!.absPercentile).toBeLessThanOrEqual(20);
    });

    it("returns null when observations are insufficient", () => {
      const shortPts = makeDailyPoints(25, "2026-01-01", (i) => 100 + i);
      expect(smaSlopeWord(shortPts, 20, 5)).toBeNull();
    });
  });

  describe("volatilityWord and regimeWords", () => {
    it("detects 荒れている when recent changes are much more volatile than past", () => {
      // First 90 days: tiny +-0.1 oscillation; last 25 days: huge +-5 oscillation
      const pts = makeDailyPoints(115, "2026-01-01", (i) => {
        if (i < 90) return 100 + (i % 2 === 0 ? 0.1 : -0.1);
        return 100 + (i % 2 === 0 ? 5 : -5);
      });
      const volPct = volatilityWord(pts, 20, "pct");
      expect(volPct).not.toBeNull();
      expect(volPct!.word).toBe("荒れている");
      expect(volPct!.percentile).toBeGreaterThanOrEqual(80);

      const volDiff = volatilityWord(pts, 20, "diff");
      expect(volDiff).not.toBeNull();
      expect(volDiff!.word).toBe("荒れている");
    });

    it("detects 静か when recent changes are much calmer than past", () => {
      // First 90 days: large +-5 oscillation; last 25 days: tiny +-0.05 oscillation
      const pts = makeDailyPoints(115, "2026-01-01", (i) => {
        if (i < 90) return 100 + (i % 2 === 0 ? 5 : -5);
        return 100 + (i % 2 === 0 ? 0.05 : -0.05);
      });
      const vol = volatilityWord(pts, 20, "pct");
      expect(vol).not.toBeNull();
      expect(vol!.word).toBe("静か");
      expect(vol!.percentile).toBeLessThanOrEqual(20);
    });

    it("combines trend and volatility into regimeWords and returns null if insufficient", () => {
      // First 90 days: choppy oscillation; last 30 days: smooth steady rise
      const pts = makeDailyPoints(120, "2026-01-01", (i) => {
        if (i < 90) return 100 + (i % 2 === 0 ? 8 : -8);
        return 100 + (i - 89) * 1.5;
      });
      const regime = regimeWords(pts, "diff");
      expect(regime).not.toBeNull();
      expect(regime!.trend).toBe("上向き");
      expect(regime!.vol).toBe("静か");
      expect(regime!.text).toBe("上向き・静か");

      const tooShort = makeDailyPoints(20, "2026-01-01", (i) => 100 + i);
      expect(regimeWords(tooShort, "pct")).toBeNull();
    });
  });
});
