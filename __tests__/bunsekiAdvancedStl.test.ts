import { describe, expect, it } from "vitest";
import {
  STL_DEFAULTS,
  seasonWord,
  stlDecompose,
} from "@/lib/bunseki/advanced/stl";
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

function monthDate(startYear: number, offsetMonths: number): string {
  const total = startYear * 12 + offsetMonths;
  const y = Math.floor(total / 12);
  const m = (total % 12) + 1;
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-01`;
}

describe("stlDecompose / seasonWord", () => {
  it("STL_DEFAULTS に標準の周期・窓幅が明示されている", () => {
    expect(STL_DEFAULTS.period).toBe(12);
    expect([7, 13]).toContain(STL_DEFAULTS.seasonalWindow);
    expect(STL_DEFAULTS.trendWindow % 2).toBe(1);
    expect(STL_DEFAULTS.trendWindow).toBeGreaterThanOrEqual(
      Math.round(STL_DEFAULTS.period * 1.5),
    );
    expect(STL_DEFAULTS.robust).toBe(false);
  });

  it("人工の『傾向＋12か月周期の正弦＋小さな雑音』から傾向と季節を小さい誤差で復元する", () => {
    const n = 72; // 6年分
    const normal = makeGaussian(42);
    const trueTrend: number[] = [];
    const trueSeasonal: number[] = [];
    const points: DatePoint[] = [];

    for (let t = 0; t < n; t++) {
      const tr = 100 + 0.35 * t + 4 * Math.sin((2 * Math.PI * t) / 144);
      const se = 8 * Math.sin((2 * Math.PI * t) / 12);
      const noise = 0.25 * normal();
      trueTrend.push(tr);
      trueSeasonal.push(se);
      points.push({ date: monthDate(2019, t), value: tr + se + noise });
    }

    const res = stlDecompose(points, { period: 12, robust: false });
    expect(res).not.toBeNull();
    if (!res) return;

    expect(res.trend).toHaveLength(n);
    expect(res.seasonal).toHaveLength(n);
    expect(res.remainder).toHaveLength(n);
    expect(res.interpolatedMonths).toBe(0);

    // 厳密に trend + seasonal + remainder = 元の系列
    for (let i = 0; i < n; i++) {
      const sum =
        res.trend[i].value + res.seasonal[i].value + res.remainder[i].value;
      expect(sum).toBeCloseTo(points[i].value, 11);
      expect(res.trend[i].date).toBe(points[i].date);
      expect(res.seasonal[i].date).toBe(points[i].date);
      expect(res.remainder[i].date).toBe(points[i].date);
    }

    // 傾向・季節の復元誤差（RMSE）が元の振幅に対して十分小さいこと
    let trendSq = 0;
    let seasonalSq = 0;
    for (let i = 0; i < n; i++) {
      trendSq += (res.trend[i].value - trueTrend[i]) ** 2;
      seasonalSq += (res.seasonal[i].value - trueSeasonal[i]) ** 2;
    }
    const trendRmse = Math.sqrt(trendSq / n);
    const seasonalRmse = Math.sqrt(seasonalSq / n);

    expect(trendRmse).toBeLessThan(0.6);
    expect(seasonalRmse).toBeLessThan(0.6);
    expect(res.seasonalStrength).toBeGreaterThan(0.9);
    expect(res.trendStrength).toBeGreaterThan(0.9);
    expect(res.seasonalWord).toBe("季節の影響が強い");
  });

  it("定数系列では季節成分が 0・季節の強さが 0 になり、厳密加算性を保つ", () => {
    const points: DatePoint[] = Array.from({ length: 36 }, (_, t) => ({
      date: monthDate(2021, t),
      value: 123.45,
    }));

    const res = stlDecompose(points);
    expect(res).not.toBeNull();
    if (!res) return;

    for (let i = 0; i < points.length; i++) {
      expect(Math.abs(res.seasonal[i].value)).toBeLessThan(1e-12);
      expect(res.trend[i].value).toBeCloseTo(123.45, 11);
      expect(Math.abs(res.remainder[i].value)).toBeLessThan(1e-12);
      expect(
        res.trend[i].value + res.seasonal[i].value + res.remainder[i].value,
      ).toBeCloseTo(123.45, 12);
    }
    expect(res.seasonalStrength).toBe(0);
    expect(res.trendStrength).toBe(0);
    expect(res.seasonalWord).toBe("季節の影響は小さい");
  });

  it("24か月未満（2周期未満）なら null を返す", () => {
    const points23: DatePoint[] = Array.from({ length: 23 }, (_, t) => ({
      date: monthDate(2022, t),
      value: 100 + Math.sin((2 * Math.PI * t) / 12),
    }));
    expect(stlDecompose(points23, { period: 12 })).toBeNull();

    const points24: DatePoint[] = Array.from({ length: 24 }, (_, t) => ({
      date: monthDate(2022, t),
      value: 100 + Math.sin((2 * Math.PI * t) / 12),
    }));
    expect(stlDecompose(points24, { period: 12 })).not.toBeNull();
  });

  it("欠測月がある月次系列は線形補間せず null を返す", () => {
    const points: DatePoint[] = [];
    for (let t = 0; t < 36; t++) {
      if (t === 15) continue; // 欠測月
      points.push({
        date: monthDate(2021, t),
        value: 50 + 5 * Math.sin((2 * Math.PI * t) / 12),
      });
    }
    expect(stlDecompose(points, { period: 12 })).toBeNull();
  });

  it("周期が合わないとき（7か月周期の波・純雑音）は季節が弱いと判定する", () => {
    const n = 72;
    const mismatchPoints: DatePoint[] = Array.from({ length: n }, (_, t) => ({
      date: monthDate(2019, t),
      value: 50 + 10 * Math.sin((2 * Math.PI * t) / 7),
    }));
    const mismatchRes = stlDecompose(mismatchPoints, { period: 12 });
    expect(mismatchRes).not.toBeNull();
    expect(mismatchRes!.seasonalStrength).toBeLessThan(0.3);
    expect(mismatchRes!.seasonalWord).toBe("季節の影響は小さい");

    const normal = makeGaussian(99);
    const noisePoints: DatePoint[] = Array.from({ length: n }, (_, t) => ({
      date: monthDate(2019, t),
      value: 50 + 5 * normal(),
    }));
    const noiseRes = stlDecompose(noisePoints, { period: 12 });
    expect(noiseRes).not.toBeNull();
    expect(noiseRes!.seasonalStrength).toBeLessThan(0.3);
    expect(noiseRes!.seasonalWord).toBe("季節の影響は小さい");
  });

  it("robust=true で単発の大きな外れ値があっても傾向と季節の歪みを抑える", () => {
    const n = 72;
    const points: DatePoint[] = Array.from({ length: n }, (_, t) => {
      const base = 100 + 0.2 * t + 6 * Math.sin((2 * Math.PI * t) / 12);
      const spike = t === 30 ? 40 : 0;
      return { date: monthDate(2019, t), value: base + spike };
    });

    const nonRobust = stlDecompose(points, { period: 12, robust: false });
    const robust = stlDecompose(points, { period: 12, robust: true });
    expect(nonRobust).not.toBeNull();
    expect(robust).not.toBeNull();

    const trueTrendAt30 = 100 + 0.2 * 30;
    const errNonRobust = Math.abs(nonRobust!.trend[30].value - trueTrendAt30);
    const errRobust = Math.abs(robust!.trend[30].value - trueTrendAt30);
    expect(errRobust).toBeLessThan(errNonRobust);
    expect(errRobust).toBeLessThan(1.5);

    // robust でも厳密加算性が成り立つ
    for (let i = 0; i < n; i++) {
      const sum =
        robust!.trend[i].value +
        robust!.seasonal[i].value +
        robust!.remainder[i].value;
      expect(sum).toBeCloseTo(points[i].value, 11);
    }
  });

  it("seasonWord が境界値 0.3・0.64 を正しく判定する", () => {
    expect(seasonWord(0)).toBe("季節の影響は小さい");
    expect(seasonWord(0.299)).toBe("季節の影響は小さい");
    expect(seasonWord(0.3)).toBe("季節の影響はある程度");
    expect(seasonWord(0.639)).toBe("季節の影響はある程度");
    expect(seasonWord(0.64)).toBe("季節の影響が強い");
    expect(seasonWord(1)).toBe("季節の影響が強い");
    expect(seasonWord(Number.NaN)).toBe("季節の影響は小さい");
  });

  it("未整列の月次入力でも日付順に分解し、元の配列を変更しない", () => {
    const ordered: DatePoint[] = Array.from({ length: 36 }, (_, t) => ({
      date: monthDate(2021, t),
      value: 100 + 5 * Math.sin((2 * Math.PI * t) / 12),
    }));
    const shuffled = [...ordered].reverse();
    const snapshot = shuffled.map((p) => ({ ...p }));

    const resOrdered = stlDecompose(ordered);
    const resShuffled = stlDecompose(shuffled);
    expect(resOrdered).not.toBeNull();
    expect(resShuffled).not.toBeNull();
    expect(resShuffled!.seasonalStrength).toBeCloseTo(
      resOrdered!.seasonalStrength,
      12,
    );
    expect(shuffled).toEqual(snapshot);
  });
});
