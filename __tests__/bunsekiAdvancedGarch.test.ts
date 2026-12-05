import { describe, expect, it } from "vitest";
import {
  MIN_GARCH_FAN_SAMPLE,
  MIN_GARCH_FIT_SAMPLE,
  compareFans,
  fanCoverage,
  fitGarch11,
  garchFan,
  pickBetterFan,
} from "@/lib/bunseki/advanced/garch";
import { addDays } from "@/lib/bunseki/anomalyRules";
import type { DatePoint } from "@/lib/bunseki/correlation";
import { buildFanBand, type FanBand } from "@/lib/bunseki/hero/fan";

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

function simulateGarchReturns(params: {
  n: number;
  omega: number;
  alpha: number;
  beta: number;
  seed: number;
}): number[] {
  const { n, omega, alpha, beta, seed } = params;
  const normal = makeGaussian(seed);
  const burnIn = 200;
  let s2 = omega / (1 - alpha - beta);
  const out: number[] = [];

  for (let t = 0; t < n + burnIn; t++) {
    const eps = Math.sqrt(s2) * normal();
    if (t >= burnIn) out.push(eps);
    s2 = omega + alpha * eps * eps + beta * s2;
  }
  return out;
}

function returnsToPriceSeries(
  returns: readonly number[],
  startDate: string,
  startPrice = 100,
): DatePoint[] {
  const out: DatePoint[] = [{ date: startDate, value: startPrice }];
  let price = startPrice;
  for (let i = 0; i < returns.length; i++) {
    price = Math.max(1, price * (1 + returns[i]));
    out.push({ date: addDays(startDate, i + 1), value: price });
  }
  return out;
}

function makeMockFan(
  horizonDays: number,
  width90: number,
  anchorValue = 100,
): FanBand {
  const half90 = width90 / 2;
  const half50 = width90 / 4;
  return {
    kind: "diff",
    anchorDate: "2026-01-01",
    anchorValue,
    gapDays: 0,
    n: 600,
    points: Array.from({ length: horizonDays }, (_, i) => ({
      date: addDays("2026-01-01", i + 1),
      horizonDays: i + 1,
      p05: anchorValue - half90,
      p25: anchorValue - half50,
      p50: anchorValue,
      p75: anchorValue + half50,
      p95: anchorValue + half90,
    })),
  };
}

const FORBIDDEN_PREDICTION_WORDS = [
  "予測",
  "見込み",
  "でしょう",
  "目標",
  "買い",
  "売り",
  "チャンス",
  "おすすめ",
] as const;

describe("fitGarch11", () => {
  it("固定シードの人工 GARCH(1,1) 系列から alpha・beta を許容誤差内で復元する", () => {
    const trueAlpha = 0.1;
    const trueBeta = 0.85;
    const trueUncondVar = 0.0001; // 日次標準偏差 1%
    const trueOmega = (1 - trueAlpha - trueBeta) * trueUncondVar;

    const returns = simulateGarchReturns({
      n: 3000,
      omega: trueOmega,
      alpha: trueAlpha,
      beta: trueBeta,
      seed: 202604,
    });

    const fit = fitGarch11(returns);
    expect(fit).not.toBeNull();
    if (!fit) return;

    expect(fit.n).toBe(3000);
    expect(fit.omega).toBeGreaterThan(0);
    expect(fit.alpha).toBeGreaterThanOrEqual(0);
    expect(fit.beta).toBeGreaterThanOrEqual(0);
    expect(fit.persistence).toBeLessThan(1);
    expect(fit.persistence).toBeCloseTo(fit.alpha + fit.beta, 12);
    expect(Math.abs(fit.alpha - trueAlpha)).toBeLessThan(0.04);
    expect(Math.abs(fit.beta - trueBeta)).toBeLessThan(0.06);
    expect(fit.lastVar).toBeGreaterThan(0);
    expect(Number.isFinite(fit.logLik)).toBe(true);
  });

  it("定数・ほぼ定数の系列や標本不足で null を返す", () => {
    expect(fitGarch11(new Array<number>(500).fill(0))).toBeNull();
    expect(fitGarch11(new Array<number>(500).fill(0.01))).toBeNull();
    expect(
      fitGarch11(
        Array.from({ length: 500 }, (_, i) => 1 + (i % 2 === 0 ? 0 : 1e-12)),
      ),
    ).toBeNull();
    expect(
      fitGarch11(
        Array.from({ length: MIN_GARCH_FIT_SAMPLE - 1 }, (_, i) =>
          i % 2 === 0 ? 0.01 : -0.01,
        ),
      ),
    ).toBeNull();
  });
});

describe("garchFan", () => {
  it("標本不足（n < 500）で null を返す", () => {
    const returns = simulateGarchReturns({
      n: MIN_GARCH_FAN_SAMPLE - 1,
      omega: 0.000005,
      alpha: 0.1,
      beta: 0.85,
      seed: 101,
    });
    const points = returnsToPriceSeries(returns, "2024-01-01");
    const todayJst = points[points.length - 1].date;

    expect(
      garchFan({ points, kind: "pct", horizonDays: 30, todayJst }),
    ).toBeNull();
  });

  it("FanBand 形式で出力し、幅が horizon とともに単調増加し、中央は起点値に一致する", () => {
    const returns = simulateGarchReturns({
      n: 800,
      omega: 0.000005,
      alpha: 0.1,
      beta: 0.85,
      seed: 202,
    });
    const points = returnsToPriceSeries(returns, "2023-01-01", 150);
    const todayJst = points[points.length - 1].date;

    const fan = garchFan({ points, kind: "pct", horizonDays: 30, todayJst });
    expect(fan).not.toBeNull();
    if (!fan) return;

    expect(fan.kind).toBe("pct");
    expect(fan.anchorDate).toBe(todayJst);
    expect(fan.anchorValue).toBe(points[points.length - 1].value);
    expect(fan.gapDays).toBe(0);
    expect(fan.n).toBe(800);
    expect(fan.points).toHaveLength(30);

    let prevWidth90 = 0;
    for (let i = 0; i < fan.points.length; i++) {
      const pt = fan.points[i];
      expect(pt.horizonDays).toBe(i + 1);
      expect(pt.date).toBe(addDays(todayJst, i + 1));
      expect(pt.p50).toBeCloseTo(fan.anchorValue, 12);
      expect(pt.p05).toBeLessThan(pt.p25);
      expect(pt.p25).toBeLessThan(pt.p50);
      expect(pt.p50).toBeLessThan(pt.p75);
      expect(pt.p75).toBeLessThan(pt.p95);

      const width90 = pt.p95 - pt.p05;
      expect(width90).toBeGreaterThan(prevWidth90);
      prevWidth90 = width90;
    }
  });

  it("直近の分散が大きいと扇形の幅が大きく、静かだと幅が小さい", () => {
    const baseReturns = simulateGarchReturns({
      n: 700,
      omega: 0.000005,
      alpha: 0.12,
      beta: 0.83,
      seed: 303,
    });

    // 末尾 15 日を大きな揺れにした系列 vs 極めて静かにした系列
    const volatileReturns = [...baseReturns];
    const calmReturns = [...baseReturns];
    for (let i = baseReturns.length - 15; i < baseReturns.length; i++) {
      volatileReturns[i] = (i % 2 === 0 ? 1 : -1) * 0.045;
      calmReturns[i] = (i % 2 === 0 ? 1 : -1) * 0.0005;
    }

    const volatilePts = returnsToPriceSeries(volatileReturns, "2023-01-01");
    const calmPts = returnsToPriceSeries(calmReturns, "2023-01-01");
    // 比較しやすいよう起点値を同じ 100 に揃える（diff 系列で直接比較）
    const volatileDiffPts: DatePoint[] = volatilePts.map((p, idx) => ({
      date: p.date,
      value:
        idx === 0
          ? 0
          : volatileReturns
              .slice(0, idx)
              .reduce((acc, r) => acc + r * 100, 100),
    }));
    const calmDiffPts: DatePoint[] = calmPts.map((p, idx) => ({
      date: p.date,
      value:
        idx === 0
          ? 0
          : calmReturns.slice(0, idx).reduce((acc, r) => acc + r * 100, 100),
    }));

    const todayJst = volatileDiffPts[volatileDiffPts.length - 1].date;
    const fanVol = garchFan({
      points: volatileDiffPts,
      kind: "diff",
      horizonDays: 10,
      todayJst,
    });
    const fanCalm = garchFan({
      points: calmDiffPts,
      kind: "diff",
      horizonDays: 10,
      todayJst,
    });

    expect(fanVol).not.toBeNull();
    expect(fanCalm).not.toBeNull();

    const widthVol = fanVol!.points[0].p95 - fanVol!.points[0].p05;
    const widthCalm = fanCalm!.points[0].p95 - fanCalm!.points[0].p05;
    expect(widthVol).toBeGreaterThan(widthCalm * 1.5);
  });
});

describe("compareFans", () => {
  it("90% 幅の比 1.2・0.8 の境界で文言と状態を正しく切り替える", () => {
    const qFan = makeMockFan(30, 10);

    const larger = compareFans(qFan, makeMockFan(30, 12));
    expect(larger).not.toBeNull();
    expect(larger!.state).toBe("larger");
    expect(larger!.ratio).toBeCloseTo(1.2, 12);
    expect(larger!.text).toBe("いまは普段より揺れが大きい（1.2倍）");

    const largerBig = compareFans(qFan, makeMockFan(30, 18.4));
    expect(largerBig!.text).toBe("いまは普段より揺れが大きい（1.8倍）");

    const smaller = compareFans(qFan, makeMockFan(30, 8));
    expect(smaller!.state).toBe("smaller");
    expect(smaller!.ratio).toBeCloseTo(0.8, 12);
    expect(smaller!.text).toBe("いまは普段より揺れが小さい");

    const normalLow = compareFans(qFan, makeMockFan(30, 8.1));
    expect(normalLow!.state).toBe("normal");
    expect(normalLow!.text).toBe("普段並み");

    const normalHigh = compareFans(qFan, makeMockFan(30, 11.9));
    expect(normalHigh!.state).toBe("normal");
    expect(normalHigh!.text).toBe("普段並み");

    expect(compareFans(null, qFan)).toBeNull();
    expect(compareFans(qFan, null)).toBeNull();

    for (const r of [larger!, smaller!, normalLow!]) {
      for (const word of FORBIDDEN_PREDICTION_WORDS) {
        expect(r.text).not.toContain(word);
      }
    }
  });
});

describe("fanCoverage / pickBetterFan", () => {
  it("カバレッジ割合が 0〜1 に収まり、未来データの書き換えに依存しないこと、3 秒未満で終わること", () => {
    const returns = simulateGarchReturns({
      n: 1600,
      omega: 0.000005,
      alpha: 0.1,
      beta: 0.85,
      seed: 404,
    });
    const points = returnsToPriceSeries(returns, "2020-01-01", 100);
    const cutoffDate = points[1200].date;

    // 1. cutoffDate 以降の未来データを極端に書き換えても、todayJst=cutoffDate の結果が完全一致すること
    const mutatedFuture: DatePoint[] = points.map((p, idx) =>
      idx > 1200 ? { date: p.date, value: p.value * 5 + 999 } : p,
    );

    const garchCovOrig = fanCoverage({
      points,
      kind: "pct",
      horizonDays: 10,
      method: "garch",
      lookbackYears: 5,
      step: 5,
      todayJst: cutoffDate,
    });
    const garchCovMutated = fanCoverage({
      points: mutatedFuture,
      kind: "pct",
      horizonDays: 10,
      method: "garch",
      lookbackYears: 5,
      step: 5,
      todayJst: cutoffDate,
    });

    expect(garchCovOrig).not.toBeNull();
    expect(garchCovMutated).toEqual(garchCovOrig);

    // 単一起点の garchFan も未来書き換えに対して完全不変
    const fanOrig = garchFan({
      points,
      kind: "pct",
      horizonDays: 10,
      todayJst: cutoffDate,
    });
    const fanMutated = garchFan({
      points: mutatedFuture,
      kind: "pct",
      horizonDays: 10,
      todayJst: cutoffDate,
    });
    expect(fanMutated).toEqual(fanOrig);

    // 2. 全期間（~1600日）で quantile / garch 両方の計算時間（3秒未満）と妥当性を検証
    const t0 = performance.now();
    const qCov = fanCoverage({
      points,
      kind: "pct",
      horizonDays: 10,
      method: "quantile",
      lookbackYears: 5,
      step: 5,
    });
    const gCov = fanCoverage({
      points,
      kind: "pct",
      horizonDays: 10,
      method: "garch",
      lookbackYears: 5,
      step: 5,
    });
    const elapsedMs = performance.now() - t0;

    expect(elapsedMs).toBeLessThan(3000);
    expect(qCov).not.toBeNull();
    expect(gCov).not.toBeNull();

    for (const cov of [qCov!, gCov!]) {
      expect(cov.n).toBeGreaterThan(0);
      expect(cov.n).toBeLessThanOrEqual(120);
      expect(cov.coverage50).toBeGreaterThanOrEqual(0);
      expect(cov.coverage50).toBeLessThanOrEqual(1);
      expect(cov.coverage90).toBeGreaterThanOrEqual(0);
      expect(cov.coverage90).toBeLessThanOrEqual(1);
      expect(cov.coverage90).toBeGreaterThanOrEqual(cov.coverage50);
      expect(cov.avgWidth50).toBeGreaterThan(0);
      expect(cov.avgWidth90).toBeGreaterThan(cov.avgWidth50);
    }

    // 実系列上の quantileFan と garchFan を compareFans に渡せることも確認
    const latestDate = points[points.length - 1].date;
    const qFan = buildFanBand({
      points,
      kind: "pct",
      horizonDays: 10,
      lookbackYears: 5,
      todayJst: latestDate,
    });
    const gFan = garchFan({
      points,
      kind: "pct",
      horizonDays: 10,
      todayJst: latestDate,
    });
    const cmp = compareFans(qFan, gFan);
    expect(cmp).not.toBeNull();

    // 3. pickBetterFan が 50%・90% との差の絶対値の合計が小さい方を選ぶ
    const picked = pickBetterFan(qCov, gCov);
    expect(picked).not.toBeNull();
    const expectedWinner = gCov!.error < qCov!.error ? "garch" : "quantile";
    expect(picked!.winner).toBe(expectedWinner);
    for (const word of FORBIDDEN_PREDICTION_WORDS) {
      expect(picked!.reason).not.toContain(word);
    }
  });

  it("pickBetterFan が明示的なカバレッジ値で小さい誤差の方を選び、両方 null なら null を返す", () => {
    expect(pickBetterFan(null, null)).toBeNull();

    const qBetter = {
      method: "quantile" as const,
      horizonDays: 10,
      n: 100,
      coverage50: 0.52,
      coverage90: 0.89,
      avgWidth50: 2,
      avgWidth90: 5,
      error: 0.03,
    };
    const gWorse = {
      method: "garch" as const,
      horizonDays: 10,
      n: 100,
      coverage50: 0.62,
      coverage90: 0.96,
      avgWidth50: 2.5,
      avgWidth90: 6,
      error: 0.18,
    };
    expect(pickBetterFan(qBetter, gWorse)?.winner).toBe("quantile");

    const gBetter = {
      method: "garch" as const,
      horizonDays: 10,
      n: 100,
      coverage50: 0.5,
      coverage90: 0.91,
      avgWidth50: 2.1,
      avgWidth90: 5.1,
      error: 0.01,
    };
    expect(pickBetterFan(qBetter, gBetter)?.winner).toBe("garch");
    expect(pickBetterFan(qBetter, null)?.winner).toBe("quantile");
    expect(pickBetterFan(null, gBetter)?.winner).toBe("garch");
  });
});
