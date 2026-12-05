import { describe, expect, it } from "vitest";
import type { DatePoint } from "@/lib/bunseki/correlation";
import {
  buildThermometer,
  jacobiEigen,
  pca1,
  THERMO_NOTE,
  thermoColor,
  toMonthlyEndOfMonth,
  toMonthlyYoy,
  type ThermometerInput,
} from "@/lib/bunseki/thermo";

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pearson(xs: readonly number[], ys: readonly number[]): number {
  const n = xs.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let dx = 0;
  let dy = 0;
  for (let i = 0; i < n; i++) {
    const vx = xs[i] - mx;
    const vy = ys[i] - my;
    num += vx * vy;
    dx += vx * vx;
    dy += vy * vy;
  }
  return num / Math.sqrt(dx * dy);
}

function monthList(
  startYear: number,
  startMonth: number,
  count: number,
): string[] {
  const out: string[] = [];
  let y = startYear;
  let m = startMonth;
  for (let i = 0; i < count; i++) {
    out.push(`${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return out;
}

/**
 * 共通の単一因子 f[t]（72か月分: 先頭12か月は YoY 計算用）から 7 系列の人工データを生成する。
 * 最後の 60 か月が PCA の対象窓になる。
 */
function buildSyntheticThermoInput(
  factor60: readonly number[],
  opts: {
    seed?: number;
    noiseScale?: number;
    overrideLatest?: Partial<Record<string, number>>;
  } = {},
): ThermometerInput {
  const rand = mulberry32(opts.seed ?? 20261205);
  const noise = () => (rand() - 0.5) * 2 * (opts.noiseScale ?? 0.05);

  const n = factor60.length;
  // 先頭 12 か月の基準月 + 対象 n か月
  const allMonths = monthList(2020, 12, n + 12);
  const targetMonths = allMonths.slice(12);

  const usdjpy: DatePoint[] = [];
  const us10y: DatePoint[] = [];
  const jp10y: DatePoint[] = [];
  const cotJpy: DatePoint[] = [];
  const watcher: DatePoint[] = [];

  for (let i = 0; i < n; i++) {
    const ym = targetMonths[i];
    const f = factor60[i];
    const isLast = i === n - 1;

    const u =
      isLast && opts.overrideLatest?.usdjpy !== undefined
        ? opts.overrideLatest.usdjpy
        : 140 + 10 * f + noise();
    const u10 =
      isLast && opts.overrideLatest?.us10y !== undefined
        ? opts.overrideLatest.us10y
        : 3.5 + 0.6 * f + noise() * 0.1;
    const j10 =
      isLast && opts.overrideLatest?.jp10y !== undefined
        ? opts.overrideLatest.jp10y
        : 0.8 + 0.3 * f + noise() * 0.05;
    const cot =
      isLast && opts.overrideLatest?.cotJpy !== undefined
        ? opts.overrideLatest.cotJpy
        : -20 + 8 * f + noise();
    const w =
      isLast && opts.overrideLatest?.watcher !== undefined
        ? opts.overrideLatest.watcher
        : 50 + 5 * f + noise();

    // 日次・週次は月内に複数点を入れて月末値が選ばれることを確認できるようにする
    usdjpy.push({ date: `${ym}-10`, value: u - 3 });
    usdjpy.push({ date: `${ym}-28`, value: u });

    us10y.push({ date: `${ym}-05`, value: u10 - 0.2 });
    us10y.push({ date: `${ym}-27`, value: u10 });

    jp10y.push({ date: `${ym}-12`, value: j10 - 0.1 });
    jp10y.push({ date: `${ym}-26`, value: j10 });

    cotJpy.push({ date: `${ym}-07`, value: cot - 2 });
    cotJpy.push({ date: `${ym}-25`, value: cot });

    watcher.push({ date: `${ym}-01`, value: w });
  }

  // 物価・マンションは前年同月比（%）が factor60 に対応するように水準を組み立てる
  const cpiLevels = new Map<string, number>();
  const housingLevels = new Map<string, number>();
  for (let i = 0; i < 12; i++) {
    cpiLevels.set(allMonths[i], 100);
    housingLevels.set(allMonths[i], 100);
  }
  for (let i = 0; i < n; i++) {
    const ym = targetMonths[i];
    const prevYm = allMonths[i];
    const f = factor60[i];
    const isLast = i === n - 1;

    const cpiYoy =
      isLast && opts.overrideLatest?.cpiCarYoy !== undefined
        ? opts.overrideLatest.cpiCarYoy
        : 2.0 + 1.5 * f + noise() * 0.2;
    const housingYoy =
      isLast && opts.overrideLatest?.housingYoy !== undefined
        ? opts.overrideLatest.housingYoy
        : 4.0 + 2.0 * f + noise() * 0.2;

    cpiLevels.set(ym, cpiLevels.get(prevYm)! * (1 + cpiYoy / 100));
    housingLevels.set(ym, housingLevels.get(prevYm)! * (1 + housingYoy / 100));
  }

  const cpiCar: DatePoint[] = allMonths.map((ym) => ({
    date: `${ym}-01`,
    value: cpiLevels.get(ym)!,
  }));
  const housing: DatePoint[] = allMonths.map((ym) => ({
    date: `${ym}-01`,
    value: housingLevels.get(ym)!,
  }));

  return {
    usdjpy,
    us10y,
    jp10y,
    cotJpy,
    watcher,
    watcherRegionLabel: "南関東",
    cpiCar,
    housing,
    housingRegionLabel: "東京都",
  };
}

describe("jacobiEigen", () => {
  it("computes exact eigenvalues and orthonormal eigenvectors for a 2x2 symmetric matrix", () => {
    const a = [
      [2, 1],
      [1, 2],
    ];
    const res = jacobiEigen(a);
    expect(res.converged).toBe(true);
    expect(res.eigenvalues).toHaveLength(2);
    expect(res.eigenvalues[0]).toBeCloseTo(3, 10);
    expect(res.eigenvalues[1]).toBeCloseTo(1, 10);

    // Verify A v = lambda v and orthonormality
    for (let k = 0; k < 2; k++) {
      const v = res.eigenvectors[k];
      const lam = res.eigenvalues[k];
      const av0 = a[0][0] * v[0] + a[0][1] * v[1];
      const av1 = a[1][0] * v[0] + a[1][1] * v[1];
      expect(av0).toBeCloseTo(lam * v[0], 10);
      expect(av1).toBeCloseTo(lam * v[1], 10);
      expect(v[0] * v[0] + v[1] * v[1]).toBeCloseTo(1, 10);
    }
    const dot =
      res.eigenvectors[0][0] * res.eigenvectors[1][0] +
      res.eigenvectors[0][1] * res.eigenvectors[1][1];
    expect(dot).toBeCloseTo(0, 10);
  });

  it("computes exact eigenvalues and eigenvectors for 3x3 symmetric matrices (distinct and repeated)", () => {
    // Tridiagonal Toeplitz: eigenvalues 2 + sqrt(2), 2, 2 - sqrt(2)
    const a = [
      [2, -1, 0],
      [-1, 2, -1],
      [0, -1, 2],
    ];
    const res = jacobiEigen(a);
    expect(res.converged).toBe(true);
    expect(res.eigenvalues[0]).toBeCloseTo(2 + Math.SQRT2, 10);
    expect(res.eigenvalues[1]).toBeCloseTo(2, 10);
    expect(res.eigenvalues[2]).toBeCloseTo(2 - Math.SQRT2, 10);

    for (let k = 0; k < 3; k++) {
      const v = res.eigenvectors[k];
      const lam = res.eigenvalues[k];
      for (let r = 0; r < 3; r++) {
        const av = a[r][0] * v[0] + a[r][1] * v[1] + a[r][2] * v[2];
        expect(av).toBeCloseTo(lam * v[r], 10);
      }
    }

    // Repeated eigenvalues: 6, 3, 3
    const b = [
      [4, 1, 1],
      [1, 4, 1],
      [1, 1, 4],
    ];
    const resB = jacobiEigen(b);
    expect(resB.converged).toBe(true);
    expect(resB.eigenvalues[0]).toBeCloseTo(6, 10);
    expect(resB.eigenvalues[1]).toBeCloseTo(3, 10);
    expect(resB.eigenvalues[2]).toBeCloseTo(3, 10);
  });
});

describe("pca1", () => {
  it("recovers a single latent factor with high correlation and aligned positive sign", () => {
    const rand = mulberry32(101);
    const n = 60;
    const factor = Array.from({ length: n }, (_, t) => Math.sin(t / 6) * 2);

    const zMatrix = factor.map((f) => [
      f + (rand() - 0.5) * 0.2,
      f + (rand() - 0.5) * 0.2,
      f + (rand() - 0.5) * 0.2,
      f + (rand() - 0.5) * 0.2,
      f + (rand() - 0.5) * 0.2,
    ]);

    const res = pca1(zMatrix);
    expect(res).not.toBeNull();
    expect(res!.explained).toBeGreaterThan(0.95);
    expect(pearson(res!.scores, factor)).toBeGreaterThan(0.99);
    for (const l of res!.loadings) {
      expect(l).toBeGreaterThan(0);
    }
  });

  it("keeps the same orientation even when input columns are sign-flipped", () => {
    const rand = mulberry32(202);
    const n = 60;
    const factor = Array.from(
      { length: n },
      (_, t) => Math.cos(t / 7) + (t - 30) / 30,
    );

    const base = factor.map((f) => [
      f + (rand() - 0.5) * 0.15, // anchor (e.g. 景況感)
      f + (rand() - 0.5) * 0.15,
      f + (rand() - 0.5) * 0.15,
      f + (rand() - 0.5) * 0.15,
      f + (rand() - 0.5) * 0.15,
    ]);

    // Case 1: flip 1 non-anchor column without anchorIndex (sum of loadings still aligns)
    const flippedOne = base.map((row) => [
      row[0],
      row[1],
      row[2],
      -row[3],
      row[4],
    ]);
    const rBase = pca1(base)!;
    const rFlipOne = pca1(flippedOne)!;
    expect(pearson(rBase.scores, rFlipOne.scores)).toBeGreaterThan(0.999);
    expect(pearson(rFlipOne.scores, factor)).toBeGreaterThan(0.99);

    // Case 2: flip 3 non-anchor columns with anchorIndex=0 (anchor prioritizes positive sign)
    const flippedThree = base.map((row) => [
      row[0],
      -row[1],
      -row[2],
      -row[3],
      row[4],
    ]);
    const rFlipThree = pca1(flippedThree, { anchorIndex: 0 })!;
    expect(rFlipThree.loadings[0]).toBeGreaterThan(0);
    expect(pearson(rFlipThree.scores, factor)).toBeGreaterThan(0.99);

    // Case 3: negate entire matrix (-base) -> loadings keep positive orientation
    const negatedAll = base.map((row) => row.map((v) => -v));
    const rNeg = pca1(negatedAll, { anchorIndex: 0 })!;
    expect(rNeg.loadings[0]).toBeGreaterThan(0);
    for (let j = 0; j < rBase.loadings.length; j++) {
      expect(rNeg.loadings[j]).toBeCloseTo(rBase.loadings[j], 10);
    }
  });
});

describe("monthly aggregation helpers", () => {
  it("takes the last observation of each month for daily/weekly data and computes YoY%", () => {
    const daily: DatePoint[] = [
      { date: "2025-01-05", value: 150 },
      { date: "2025-01-31", value: 155 },
      { date: "2025-01-20", value: 152 }, // out of order input
      { date: "2025-02-14", value: 148 },
      { date: "2025-02-28", value: 149 },
    ];
    const monthly = toMonthlyEndOfMonth(daily);
    expect(monthly.get("2025-01")).toBe(155);
    expect(monthly.get("2025-02")).toBe(149);

    const levels = new Map<string, number>([
      ["2024-01", 100],
      ["2024-02", 102],
      ["2025-01", 105],
      ["2025-02", 107.1],
    ]);
    const yoy = toMonthlyYoy(levels);
    expect(yoy.size).toBe(2);
    expect(yoy.get("2025-01")).toBeCloseTo(5.0, 10);
    expect(yoy.get("2025-02")).toBeCloseTo(5.0, 10);
  });
});

describe("buildThermometer", () => {
  it("builds thermometer on 60 months of 7 series and classifies 冷えている / ふつう / 熱い at exact 20% and 80% boundaries", () => {
    // 40か月・水準5系列で同値中央順位の厳密な境界（20%, 21.25%, 78.75%, 80%）を検証
    const baseValues = Array.from({ length: 40 }, (_, i) => (i - 20) / 10);
    const levelOnly = (factor: readonly number[]): ThermometerInput => {
      const full = buildSyntheticThermoInput(factor, { noiseScale: 0 });
      return {
        usdjpy: full.usdjpy,
        us10y: full.us10y,
        jp10y: full.jp10y,
        cotJpy: full.cotJpy,
        watcher: full.watcher,
        watcherRegionLabel: full.watcherRegionLabel,
      };
    };

    // 1) exact 20%: below=7, equal=2 -> (7 + 0.5*2) / 40 * 100 = 20% -> 冷えている
    const coldBoundary = [...baseValues];
    coldBoundary[39] = coldBoundary[7];
    const coldRes = buildThermometer(levelOnly(coldBoundary));
    expect(coldRes).not.toBeNull();
    expect(coldRes!.ok).toBe(true);
    expect(coldRes!.nMonths).toBe(40);
    expect(coldRes!.latest.percentile).toBeCloseTo(20, 10);
    expect(coldRes!.latest.word).toBe("冷えている");
    expect(coldRes!.latest.level).toBeCloseTo(0.2, 10);

    // 2) just above 20%: below=8, equal=1 -> 8.5 / 40 * 100 = 21.25% -> ふつう
    const justAboveCold = [...baseValues];
    justAboveCold[39] = (baseValues[7] + baseValues[8]) / 2;
    const aboveColdRes = buildThermometer(levelOnly(justAboveCold));
    expect(aboveColdRes).not.toBeNull();
    expect(aboveColdRes!.latest.percentile).toBeCloseTo(21.25, 10);
    expect(aboveColdRes!.latest.word).toBe("ふつう");

    // 3) just below 80%: below=31, equal=1 -> 31.5 / 40 * 100 = 78.75% -> ふつう
    const justBelowHot = [...baseValues];
    justBelowHot[39] = (baseValues[30] + baseValues[31]) / 2;
    const belowHotRes = buildThermometer(levelOnly(justBelowHot));
    expect(belowHotRes).not.toBeNull();
    expect(belowHotRes!.latest.percentile).toBeCloseTo(78.75, 10);
    expect(belowHotRes!.latest.word).toBe("ふつう");

    // 4) exact 80%: below=31, equal=2 -> (31 + 0.5*2) / 40 * 100 = 80% -> 熱い
    const hotBoundary = [...baseValues];
    hotBoundary[39] = hotBoundary[31];
    const hotRes = buildThermometer(levelOnly(hotBoundary));
    expect(hotRes).not.toBeNull();
    expect(hotRes!.latest.percentile).toBeCloseTo(80, 10);
    expect(hotRes!.latest.word).toBe("熱い");
    expect(hotRes!.latest.level).toBeCloseTo(0.8, 10);

    // 5) 60か月フル7系列データでの基本構造・変換メタデータ検証
    const factor60 = Array.from({ length: 60 }, (_, i) => (i - 30) / 15);
    const fullRes = buildThermometer(buildSyntheticThermoInput(factor60));
    expect(fullRes).not.toBeNull();
    expect(fullRes!.nMonths).toBe(60);
    expect(fullRes!.scoreHistory).toHaveLength(60);
    expect(fullRes!.series).toHaveLength(7);
    expect(fullRes!.dropped).toHaveLength(0);
    expect(fullRes!.period.from).toBe("2021-12");
    expect(fullRes!.period.to).toBe("2026-11");
    expect(fullRes!.latest.word).toBe("熱い");
    expect(fullRes!.note).toBe(THERMO_NOTE);
    const cpiMeta = fullRes!.series.find((s) => s.id === "cpi-car");
    const housingMeta = fullRes!.series.find((s) => s.id === "housing");
    const usdjpyMeta = fullRes!.series.find((s) => s.id === "usdjpy");
    expect(cpiMeta?.transform).toBe("yoy");
    expect(housingMeta?.transform).toBe("yoy");
    expect(usdjpyMeta?.transform).toBe("level");
  });

  it("picks top 2 contributors by |loading * z| and formats plain Japanese phrases including 普段並み", () => {
    // 60か月のうち最新月だけ usdjpy を大きく高め、jp10y を大きく低め、他を平均付近にする
    const factor60 = Array.from({ length: 60 }, (_, i) => Math.sin(i / 4));
    factor60[59] = 0;

    const input = buildSyntheticThermoInput(factor60, {
      noiseScale: 0.01,
      overrideLatest: {
        usdjpy: 185, // z >> +0.5 -> ドル円が高め
        jp10y: -0.5, // z << -0.5 -> 日本金利が低め
      },
    });
    const res = buildThermometer(input);
    expect(res).not.toBeNull();
    expect(res!.contributors).toHaveLength(2);
    const ids = res!.contributors.map((c) => c.id);
    expect(ids).toContain("usdjpy");
    expect(ids).toContain("jp10y");

    const usdjpyContrib = res!.contributors.find((c) => c.id === "usdjpy")!;
    const jp10yContrib = res!.contributors.find((c) => c.id === "jp10y")!;
    expect(usdjpyContrib.phrase).toBe("ドル円が高め");
    expect(jp10yContrib.phrase).toBe("日本金利が低め");

    // すべて z が ±0.5 以内のときは「普段並み」になる
    const calmFactor = Array.from({ length: 60 }, (_, i) => Math.sin(i / 4));
    calmFactor[59] = 0;
    const calmRes = buildThermometer(
      buildSyntheticThermoInput(calmFactor, { noiseScale: 0 }),
    );
    expect(calmRes).not.toBeNull();
    for (const c of calmRes!.contributors) {
      expect(c.phrase).toContain("普段並み");
    }
  });

  it("returns null when aligned months are fewer than 36", () => {
    const shortFactor = Array.from({ length: 35 }, (_, i) => Math.sin(i / 3));
    const res = buildThermometer(buildSyntheticThermoInput(shortFactor));
    expect(res).toBeNull();
  });

  it("drops a missing series and records it in dropped, and returns null when fewer than 4 series remain", () => {
    const factor60 = Array.from({ length: 60 }, (_, i) => Math.sin(i / 5));
    const base = buildSyntheticThermoInput(factor60);

    // 1系列（housing）が欠損 -> 残り6系列で計算し dropped に載る
    const oneMissing = buildThermometer({ ...base, housing: undefined });
    expect(oneMissing).not.toBeNull();
    expect(oneMissing!.series).toHaveLength(6);
    expect(oneMissing!.dropped).toHaveLength(1);
    expect(oneMissing!.dropped[0].id).toBe("housing");

    // 4系列欠損（残り3系列）-> null
    const tooFew = buildThermometer({
      usdjpy: base.usdjpy,
      us10y: base.us10y,
      jp10y: base.jp10y,
    });
    expect(tooFew).toBeNull();
  });

  it("excludes incomplete current month when todayJst is mid-month", () => {
    const factor60 = Array.from({ length: 60 }, (_, i) => (i - 30) / 15);
    const base = buildSyntheticThermoInput(factor60);
    // targetMonths ends at 2026-11. Pass todayJst = 2026-11-15 -> 2026-11 is incomplete, so latest must be 2026-10
    const res = buildThermometer({ ...base, todayJst: "2026-11-15" });
    expect(res).not.toBeNull();
    expect(res!.latest.month).toBe("2026-10");
    expect(res!.nMonths).toBe(59);
  });

  it("reports limitingSeries and latestOtherMonth when one series ends earlier than the others", () => {
    const factor60 = Array.from({ length: 60 }, (_, i) => (i - 30) / 15);
    const base = buildSyntheticThermoInput(factor60);
    // base targetMonths: 2021-12..2026-11.
    // Truncate housing to 2026-04, watcher & cpiCar to 2026-10, keep daily series through 2026-11.
    const housingShort = base.housing!.filter((p) => p.date <= "2026-04-30");
    const watcherShort = base.watcher!.filter((p) => p.date <= "2026-10-31");
    const cpiShort = base.cpiCar!.filter((p) => p.date <= "2026-10-31");

    const lagged = buildThermometer({
      ...base,
      todayJst: "2026-12-05",
      housing: housingShort,
      watcher: watcherShort,
      cpiCar: cpiShort,
    });
    expect(lagged).not.toBeNull();
    expect(lagged!.period.to).toBe("2026-04");
    expect(lagged!.limitingSeries).toEqual({
      id: "housing",
      label: "マンション価格（東京都）",
      lastMonth: "2026-04",
    });
    expect(lagged!.latestOtherMonth).toBe("2026-10");

    // When all series end at the same month, limitingSeries.lastMonth === latestOtherMonth
    const aligned = buildThermometer(base);
    expect(aligned).not.toBeNull();
    expect(aligned!.limitingSeries.lastMonth).toBe("2026-11");
    expect(aligned!.latestOtherMonth).toBe("2026-11");
  });

  it("contains no forbidden prediction or investment words in any output string", () => {
    const factor60 = Array.from({ length: 60 }, (_, i) => (i - 30) / 15);
    const res = buildThermometer(buildSyntheticThermoInput(factor60))!;
    const allTexts = [
      res.note,
      res.latest.word,
      ...res.contributors.flatMap((c) => [c.label, c.phrase]),
      ...res.loadings.map((l) => l.label),
      ...res.series.flatMap((s) => [s.label, s.source]),
      ...res.dropped.flatMap((d) => [d.label, d.reason]),
    ].join(" ");

    const forbidden = [
      "予測",
      "見込み",
      "でしょう",
      "目標",
      "買い",
      "売り",
      "チャンス",
      "おすすめ",
    ];
    for (const w of forbidden) {
      expect(allTexts, `forbidden word: ${w}`).not.toContain(w);
    }
  });
});

describe("thermoColor", () => {
  it("interpolates linearly from navy #1e3a6e (0) to gold #c9a54a (1) with clamping", () => {
    expect(thermoColor(0)).toBe("#1e3a6e");
    expect(thermoColor(1)).toBe("#c9a54a");
    expect(thermoColor(-0.5)).toBe("#1e3a6e");
    expect(thermoColor(1.5)).toBe("#c9a54a");
    // Midpoint (0.5): R=round(115.5)=116(0x74), G=round(111.5)=112(0x70), B=round(92)=92(0x5c)
    expect(thermoColor(0.5)).toBe("#74705c");
  });
});
