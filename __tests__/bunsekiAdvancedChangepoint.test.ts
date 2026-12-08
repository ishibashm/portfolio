import { describe, expect, it } from "vitest";
import {
  CHANGEPOINT_LABEL,
  bicPenalty,
  changePointDates,
  detectChangePoints,
  detectOnWeekly,
  filterAndMergeChangePoints,
  standardize,
} from "@/lib/bunseki/advanced/changepoint";
import { addDays } from "@/lib/bunseki/anomalyRules";
import type { DatePoint } from "@/lib/bunseki/correlation";

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeGaussian(seed: number): () => number {
  const rand = mulberry32(seed);
  return () => {
    const u1 = Math.max(1e-12, rand());
    const u2 = rand();
    return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  };
}

/**
 * 検証用のナイーブ O(n^2) 厳密動的計画法（PELT 剪定の厳密性確認用）。
 */
function naiveDpChangePoints(
  values: readonly number[],
  minSegment: number,
  beta: number,
): number[] {
  const { values: z } = standardize(values);
  const n = z.length;
  const p1 = new Float64Array(n + 1);
  const p2 = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) {
    p1[i + 1] = p1[i] + z[i];
    p2[i + 1] = p2[i] + z[i] * z[i];
  }
  const cost = (s: number, e: number) => {
    const len = e - s;
    const sum = p1[e] - p1[s];
    const sq = p2[e] - p2[s];
    return Math.max(0, sq - (sum * sum) / len);
  };
  const F = new Float64Array(n + 1).fill(Number.POSITIVE_INFINITY);
  const prev = new Int32Array(n + 1);
  F[0] = -beta;
  for (let t = minSegment; t <= n; t++) {
    let best = Number.POSITIVE_INFINITY;
    let bestS = 0;
    for (let s = 0; s <= t - minSegment; s++) {
      if (!Number.isFinite(F[s])) continue;
      const c = F[s] + cost(s, t) + beta;
      if (c < best) {
        best = c;
        bestS = s;
      }
    }
    F[t] = best;
    prev[t] = bestS;
  }
  const out: number[] = [];
  let cur = prev[n];
  while (cur > 0) {
    out.push(cur);
    cur = prev[cur];
  }
  return out.reverse();
}

describe("changepoint (PELT / BIC)", () => {
  it("bicPenalty が 2 * sigma2 * ln(n) を返す", () => {
    expect(bicPenalty(100, 1)).toBeCloseTo(2 * Math.log(100), 12);
    expect(bicPenalty(250, 2.5)).toBeCloseTo(5 * Math.log(250), 12);
    expect(bicPenalty(1, 1)).toBe(0);
    expect(bicPenalty(100, 0)).toBe(0);
    expect(CHANGEPOINT_LABEL).toBe("流れが変わった時期");
  });

  it("standardize が平均 0・標準偏差 1 に変換し、定数系列は sd=0 を返す", () => {
    const res = standardize([10, 20, 30, 40]);
    expect(res.mean).toBeCloseTo(25, 12);
    expect(res.sd).toBeGreaterThan(0);
    const zMean = res.values.reduce((a, b) => a + b, 0) / res.values.length;
    const zVar = res.values.reduce((a, b) => a + b * b, 0) / res.values.length;
    expect(zMean).toBeCloseTo(0, 12);
    expect(zVar).toBeCloseTo(1, 12);

    const flat = standardize([5, 5, 5, 5]);
    expect(flat.sd).toBe(0);
    expect(flat.values).toEqual([0, 0, 0, 0]);
  });

  it("人工の階段状の平均変化（複数箇所）を ±数点以内で復元する", () => {
    const normal = makeGaussian(1234);
    const values: number[] = [];
    // 既知の変化点: index = 40, 90, 140
    for (let i = 0; i < 190; i++) {
      const level = i < 40 ? 10 : i < 90 ? 15 : i < 140 ? 9 : 14;
      values.push(level + 0.6 * normal());
    }

    const cps = detectChangePoints(values, {
      penalty: "bic",
      minSegment: 6,
      maxChangePoints: 8,
    });

    expect(cps).toHaveLength(3);
    expect(Math.abs(cps[0] - 40)).toBeLessThanOrEqual(3);
    expect(Math.abs(cps[1] - 90)).toBeLessThanOrEqual(3);
    expect(Math.abs(cps[2] - 140)).toBeLessThanOrEqual(3);
  });

  it("PELT の解がナイーブ O(n^2) 厳密 DP と完全に一致する", () => {
    const normal = makeGaussian(77);
    const values = Array.from({ length: 120 }, (_, i) => {
      const base = i < 35 ? 0 : i < 75 ? 2.5 : 0.5;
      return base + 0.7 * normal();
    });
    const beta = bicPenalty(values.length, 1);
    const pelt = detectChangePoints(values, {
      penalty: "bic",
      minSegment: 6,
      maxChangePoints: 20,
    });
    const naive = naiveDpChangePoints(values, 6, beta);
    expect(pelt).toEqual(naive);
  });

  it("変化のない系列（定数・大きな雑音のみ）で BIC が過検出しない", () => {
    const flat = new Array<number>(100).fill(50);
    expect(detectChangePoints(flat)).toEqual([]);

    // 複数シードの大きな雑音（標準偏差 50）で過検出しないこと
    for (const seed of [11, 22, 33, 44, 55]) {
      const normal = makeGaussian(seed);
      const noisy = Array.from({ length: 200 }, () => 100 + 50 * normal());
      const cps = detectChangePoints(noisy, {
        penalty: "bic",
        minSegment: 6,
        maxChangePoints: 8,
      });
      expect(cps).toEqual([]);
    }
  });

  it("maxChangePoints で効果の大きい順に打ち切り、minSegment で近接候補を統合する", () => {
    // 5つの明確な段差を作成（段差の大きさ: 2, 10, 4, 12, 6）
    const levels = [0, 2, 12, 8, 20, 14];
    const values: number[] = [];
    for (const lv of levels) {
      for (let k = 0; k < 20; k++) values.push(lv);
    }

    const capped = detectChangePoints(values, {
      penalty: 1,
      minSegment: 6,
      maxChangePoints: 2,
    });
    expect(capped).toHaveLength(2);
    // 最も大きい段差は index 40 (+10) と index 80 (+12)
    expect(capped).toEqual([40, 80]);

    // 近接する候補（距離 < minSegment=10）を filterAndMergeChangePoints で統合
    const merged = filterAndMergeChangePoints(values, [38, 40, 43, 80], {
      minSegment: 10,
      maxChangePoints: 8,
      minEffectSd: 0.5,
    });
    expect(merged.length).toBe(2);
    expect(merged[1] - merged[0]).toBeGreaterThanOrEqual(10);
  });

  it("changePointDates が日付・向き・前後平均を返し、標準偏差 0.5 倍未満の変化を除く", () => {
    // 大きな段差 (+20) と小さな段差 (+0.3, sd の 0.5 倍未満)
    const values: number[] = [];
    for (let i = 0; i < 90; i++) {
      if (i < 30) values.push(100);
      else if (i < 60) values.push(100.3);
      else values.push(120);
    }
    const points: DatePoint[] = values.map((v, i) => ({
      date: addDays("2024-01-01", i),
      value: v,
    }));

    // ペナルティを小さくしても 0.5*sd 未満の index=30 は除かれる
    const dates = changePointDates(points, {
      penalty: 0.5,
      minSegment: 6,
      maxChangePoints: 8,
    });
    expect(dates).toHaveLength(1);
    expect(dates[0].index).toBe(60);
    expect(dates[0].date).toBe(addDays("2024-01-01", 60));
    expect(dates[0].direction).toBe("上");
    expect(dates[0].meanBefore).toBeCloseTo(100.15, 2);
    expect(dates[0].meanAfter).toBeCloseTo(120, 2);

    // 下向きの変化も確認
    const downPoints: DatePoint[] = values.map((v, i) => ({
      date: addDays("2024-01-01", i),
      value: 220 - v,
    }));
    const downDates = changePointDates(downPoints, { penalty: 0.5 });
    expect(downDates).toHaveLength(1);
    expect(downDates[0].direction).toBe("下");
  });

  it("detectOnWeekly が 5 年分の日次系列から変化点日付を高速に検出する", () => {
    const normal = makeGaussian(2025);
    const totalDays = 1825; // 約5年
    const jumpDay1 = 600;
    const jumpDay2 = 1200;
    const daily: DatePoint[] = Array.from({ length: totalDays }, (_, i) => {
      const level = i < jumpDay1 ? 110 : i < jumpDay2 ? 145 : 125;
      return {
        date: addDays("2020-01-01", i),
        value: level + 1.5 * normal(),
      };
    });

    const t0 = performance.now();
    const cps = detectOnWeekly(daily, {
      penalty: "bic",
      minSegment: 6,
      maxChangePoints: 8,
    });
    const elapsedMs = performance.now() - t0;

    expect(elapsedMs).toBeLessThan(500);
    expect(cps).toHaveLength(2);
    expect(Math.abs(cps[0].index - jumpDay1)).toBeLessThanOrEqual(14);
    expect(cps[0].direction).toBe("上");
    expect(Math.abs(cps[1].index - jumpDay2)).toBeLessThanOrEqual(14);
    expect(cps[1].direction).toBe("下");
    expect(daily[cps[0].index].date).toBe(cps[0].date);
    expect(daily[cps[1].index].date).toBe(cps[1].date);
  });

  it("1300 点の直接 PELT 計算が 1 秒未満で完了する", () => {
    const normal = makeGaussian(999);
    const values = Array.from({ length: 1300 }, (_, i) => {
      const base = i < 400 ? 10 : i < 850 ? 15 : 11;
      return base + normal();
    });

    const t0 = performance.now();
    const cps = detectChangePoints(values, {
      penalty: "bic",
      minSegment: 6,
      maxChangePoints: 8,
    });
    const elapsedMs = performance.now() - t0;

    expect(elapsedMs).toBeLessThan(1000);
    expect(cps).toHaveLength(2);
    expect(Math.abs(cps[0] - 400)).toBeLessThanOrEqual(5);
    expect(Math.abs(cps[1] - 850)).toBeLessThanOrEqual(5);
  });
});
