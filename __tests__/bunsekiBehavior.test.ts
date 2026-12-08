import fs from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { addDays } from "@/lib/bunseki/anomalyRules";
import {
  buildAnchor,
  crowdCounterExample,
  crowdMood,
  formatHeuristicLabel,
  HEURISTIC_TAGS,
  moneyHalfLife,
  realRate,
  waitCost,
  type AnchorKind,
} from "@/lib/bunseki/behavior";
import type { DatePoint } from "@/lib/bunseki/correlation";
import type { HeroRowId } from "@/lib/bunseki/hero/rows";

const BEHAVIOR_SRC_DIR = path.join(
  __dirname,
  "..",
  "src",
  "lib",
  "bunseki",
  "behavior",
);
const CPI_HEADLINE_SRC = path.join(
  __dirname,
  "..",
  "src",
  "lib",
  "bunseki",
  "cpiHeadline.ts",
);

const FORBIDDEN_WORDS = [
  "予測",
  "見込み",
  "でしょう",
  "目標",
  "買い",
  "売り",
  "チャンス",
  "おすすめ",
];

function makeMonthlySeries(
  startYear: number,
  startMonth: number,
  values: readonly number[],
): DatePoint[] {
  const out: DatePoint[] = [];
  let y = startYear;
  let m = startMonth;
  for (const value of values) {
    out.push({
      date: `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-01`,
      value,
    });
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return out;
}

function makeWeeklySeries(
  startDate: string,
  values: readonly number[],
): DatePoint[] {
  return values.map((value, i) => ({
    date: addDays(startDate, i * 7),
    value,
  }));
}

describe("moneyHalfLife", () => {
  it("computes ln(2)/ln(1+pi) rounded to 0.1 years for positive YoY", () => {
    // 2.3275% -> ln(2)/ln(1.023275) ≈ 30.125 -> 30.1
    const res = moneyHalfLife(2.3275);
    expect(res.state).toBe("ok");
    expect(res.years).toBe(30.1);
    expect(res.yoyPct).toBe(2.3275);
    expect(res.word).toContain("約30.1年");
    expect(res.word).toContain("+2.3%");
    expect(res.word).toContain("買う力");

    // 100% -> ln(2)/ln(2) = 1.0
    const res100 = moneyHalfLife(100);
    expect(res100.state).toBe("ok");
    expect(res100.years).toBe(1.0);
    expect(res100.word).toContain("約1.0年");
  });

  it("shows 100年以上 for very small positive inflation and handles huge inflation", () => {
    const tiny = moneyHalfLife(0.5);
    expect(tiny.state).toBe("ok");
    expect(tiny.years).toBeGreaterThan(100);
    expect(tiny.word).toContain("100年以上");

    const huge = moneyHalfLife(10000);
    expect(huge.state).toBe("ok");
    expect(huge.years).toBe(0.2);
    expect(huge.word).toContain("約0.2年");

    const extreme = moneyHalfLife(1e12);
    expect(extreme.state).toBe("ok");
    expect(extreme.years).toBe(0);
    expect(extreme.word).toContain("0.1年未満");
  });

  it("returns deflation state for pi = 0 and negative pi", () => {
    const zero = moneyHalfLife(0);
    expect(zero.state).toBe("deflation");
    expect(zero.years).toBeNull();
    expect(zero.word).toContain("いまは目減りしていない");

    const neg = moneyHalfLife(-1.2);
    expect(neg.state).toBe("deflation");
    expect(neg.years).toBeNull();
    expect(neg.word).toBe("いまは目減りしていない（物価が下がっている）");
  });

  it("returns unavailable for null, undefined, NaN, and Infinity", () => {
    for (const v of [null, undefined, Number.NaN, Number.POSITIVE_INFINITY]) {
      const res = moneyHalfLife(v);
      expect(res.state).toBe("unavailable");
      expect(res.years).toBeNull();
      expect(res.yoyPct).toBeNull();
      expect(res.word).toBe("取得できませんでした");
    }
  });
});

describe("realRate", () => {
  it("computes nominal minus CPI YoY to 2 decimal places and shows cpiDate", () => {
    const res = realRate({
      nominalPct: 2.81,
      nominalDate: "2026-12-04",
      cpiYoyPct: 3.1,
      cpiDate: "2026-10-01",
    });
    expect(res.realPct).toBe(-0.29);
    expect(res.nominalDate).toBe("2026-12-04");
    expect(res.cpiDate).toBe("2026-10-01");
    expect(res.word).toContain("2.81%");
    expect(res.word).toContain("+3.1%");
    expect(res.word).toContain("−0.29%");
    expect(res.word).toContain("預けても買う力は目減りする目安");
    expect(res.word).toContain("2026-10");
  });

  it("handles positive, zero, negative nominal, and missing inputs", () => {
    const pos = realRate({
      nominalPct: 2.5,
      nominalDate: "2026-12-04",
      cpiYoyPct: 1.0,
      cpiDate: "2026-10-01",
    });
    expect(pos.realPct).toBe(1.5);
    expect(pos.word).toContain("+1.50%");
    expect(pos.word).toContain("上回る目安");

    const zero = realRate({
      nominalPct: 2.0,
      nominalDate: "2026-12-04",
      cpiYoyPct: 2.0,
      cpiDate: "2026-10-01",
    });
    expect(zero.realPct).toBe(0);
    expect(Object.is(zero.realPct, -0)).toBe(false);

    const missing = realRate({
      nominalPct: null,
      nominalDate: null,
      cpiYoyPct: 2.3,
      cpiDate: "2026-10-01",
    });
    expect(missing.realPct).toBeNull();
    expect(missing.word).toBe("取得できませんでした");
  });
});

describe("buildAnchor", () => {
  it("computes 1y ago, changePct, 5y rangePos, and mid-rank percentile for daily series", () => {
    // 5 years of daily points from 2021-12-01 to 2026-12-01 (step 5 days -> ~366 points)
    const points: DatePoint[] = [];
    for (let d = 0; d <= 1826; d += 5) {
      const date = addDays("2021-12-01", d);
      // Linearly rises from 100 to 160, except set exact anchor value near 2025-12-01
      const value = 100 + (d / 1826) * 60;
      points.push({ date, value });
    }
    // Set exact known point at 2025-11-30 (1 day before 1y ago of 2026-12-01) and 2026-12-01
    points.push({ date: "2025-11-30", value: 150.1 });
    points.push({ date: "2026-12-01", value: 155.2 });

    const res = buildAnchor({
      points,
      todayJst: "2026-12-05",
      kind: "usdjpy",
    });

    expect(res.current).toEqual({ date: "2026-12-01", value: 155.2 });
    expect(res.oneYearAgo).toEqual({ date: "2025-11-30", value: 150.1 });
    expect(res.changePct).toBeCloseTo(((155.2 - 150.1) / 150.1) * 100, 5);
    // min = 100, max = 160 -> (155.2 - 100) / 60 = 0.92 -> 上から8%
    expect(res.rangePos).toBeCloseTo(0.92, 2);
    expect(res.percentile).not.toBeNull();
    expect(res.word).toContain("1年前 150.1円");
    expect(res.word).toContain("5年の幅の上から8%");
  });

  it("enforces 10-day gap for daily and 45-day gap for monthly/weekly series", () => {
    // Daily gap = 15 days before 1y ago -> must be null
    const dailyGapped: DatePoint[] = [
      { date: "2021-12-01", value: 110 },
      { date: "2025-11-15", value: 140 },
      { date: "2026-12-01", value: 150 },
    ];
    const dailyRes = buildAnchor({
      points: dailyGapped,
      todayJst: "2026-12-05",
      kind: "usdjpy",
    });
    expect(dailyRes.oneYearAgo).toBeNull();
    expect(dailyRes.word).toContain("1年前 取得できません");

    // Monthly gap = 31 days before 1y ago -> accepted (<= 45 days)
    const monthlyPoints = makeMonthlySeries(
      2021,
      10,
      Array.from({ length: 61 }, (_, i) => 40 + (i % 20)),
    ).filter((p) => p.date !== "2025-10-01"); // drop exact month, leaving 2025-09-01 (30 days earlier)

    const monthlyRes = buildAnchor({
      points: monthlyPoints,
      todayJst: "2026-12-05",
      kind: "watcher",
    });
    expect(monthlyRes.oneYearAgo?.date).toBe("2025-09-01");
    expect(monthlyRes.rangePos).not.toBeNull();
    expect(monthlyRes.percentile).not.toBeNull();
  });

  it("returns null rangePos and percentile with 例が少ない when history span is under 3 years", () => {
    const shortMonthly = makeMonthlySeries(
      2024,
      6,
      Array.from({ length: 24 }, (_, i) => 1.0 + i * 0.1),
    );
    const res = buildAnchor({
      points: shortMonthly,
      todayJst: "2026-12-05",
      kind: "cpi-car",
    });
    expect(res.current).not.toBeNull();
    expect(res.oneYearAgo).not.toBeNull();
    expect(res.rangePos).toBeNull();
    expect(res.percentile).toBeNull();
    expect(res.word).toContain("例が少ない");
  });

  it("handles empty series, mid-rank ties, constant values, and all 7 anchor kinds", () => {
    const empty = buildAnchor({
      points: [],
      todayJst: "2026-12-05",
      kind: "jp10y",
    });
    expect(empty.current).toBeNull();
    expect(empty.word).toBe("取得できませんでした");

    // Constant series over 4 years -> rangePos = 0.5, percentile = 50 (mid-rank)
    const flat = makeMonthlySeries(
      2022,
      1,
      Array.from({ length: 50 }, () => 50),
    );
    const flatRes = buildAnchor({
      points: flat,
      todayJst: "2026-12-05",
      kind: "watcher",
    });
    expect(flatRes.rangePos).toBe(0.5);
    expect(flatRes.percentile).toBe(50);
    expect(flatRes.word).toContain("5年の幅の中ほど");

    const kinds: AnchorKind[] = [
      "usdjpy",
      "us10y",
      "jp10y",
      "cot-jpy",
      "watcher",
      "cpi-car",
      "housing",
    ];
    for (const kind of kinds) {
      const r = buildAnchor({
        points: flat,
        todayJst: "2026-12-05",
        kind,
      });
      expect(r.current).not.toBeNull();
      expect(r.word.length).toBeGreaterThan(0);
    }
  });
});

describe("waitCost", () => {
  it("computes monthly compound rate and rounds deltaYen to nearest 100 yen", () => {
    // 2.3275% YoY on 300,000 yen -> monthly ~0.1919%, raw delta ~575.8 -> 600 yen
    const res = waitCost({ amountYen: 300_000, yoyPct: 2.3275 });
    expect(res.state).toBe("ok");
    expect(res.monthlyPct).toBeCloseTo(
      (Math.pow(1.023275, 1 / 12) - 1) * 100,
      6,
    );
    expect(res.deltaYen).toBe(600);
    expect(res.word).toContain("30万円の品物");
    expect(res.word).toContain("約+600円");
    expect(res.word).not.toContain("買い物");

    // 100% YoY on 300,000 yen -> monthly ~5.946%, raw delta ~17,839 -> 17,800 yen
    const huge = waitCost({ amountYen: 300_000, yoyPct: 100 });
    expect(huge.state).toBe("ok");
    expect(huge.deltaYen).toBe(17_800);
    expect(huge.word).toContain("約+17,800円");

    // Tiny YoY -> rounds to 0 -> 100円未満
    const tiny = waitCost({ amountYen: 300_000, yoyPct: 0.1 });
    expect(tiny.state).toBe("ok");
    expect(tiny.deltaYen).toBe(0);
    expect(tiny.word).toContain("100円未満");
  });

  it("handles pi <= 0 and missing/invalid inputs", () => {
    const zero = waitCost({ amountYen: 300_000, yoyPct: 0 });
    expect(zero.state).toBe("deflation");
    expect(zero.deltaYen).toBe(0);
    expect(zero.word).toContain("待つコストは出ません");

    const neg = waitCost({ amountYen: 300_000, yoyPct: -1.5 });
    expect(neg.state).toBe("deflation");
    expect(neg.deltaYen).toBe(0);
    expect(neg.word).toBe(
      "過去1年は物価が下がっていたので、待つコストは出ません",
    );

    const missing = waitCost({ amountYen: 300_000, yoyPct: null });
    expect(missing.state).toBe("unavailable");
    expect(missing.deltaYen).toBeNull();
    expect(missing.word).toBe("取得できませんでした");

    const badAmount = waitCost({ amountYen: 0, yoyPct: 2.5 });
    expect(badAmount.state).toBe("unavailable");
  });
});

describe("crowdMood", () => {
  it("activates only when latest value is in top 10% or bottom 10% of 5-year distribution", () => {
    // 100 weekly points: 0..98 then extreme high 200
    const cotHigh = makeWeeklySeries("2024-01-02", [
      ...Array.from({ length: 99 }, (_, i) => i - 50),
      200,
    ]);
    // 60 monthly points: 10..68 then middle 40
    const watcherMid = makeMonthlySeries(2021, 11, [
      ...Array.from({ length: 59 }, (_, i) => 30 + (i % 20)),
      40,
    ]);

    const res = crowdMood({ cot: cotHigh, watcher: watcherMid });
    expect(res.active).toBe(true);
    expect(res.items).toHaveLength(1);
    expect(res.items[0].id).toBe("cot-jpy");
    expect(res.items[0].side).toBe("上");
    expect(res.items[0].percentile).toBeGreaterThanOrEqual(90);
    expect(res.text).toContain("みんなが同じ向きに寄っている");
    expect(res.text).toContain("CFTC円の建玉");
    expect(res.text).toContain("上寄り");

    // Both in middle -> inactive, text null
    const cotMid = makeWeeklySeries("2024-01-02", [
      ...Array.from({ length: 99 }, (_, i) => i - 50),
      0,
    ]);
    const inactive = crowdMood({ cot: cotMid, watcher: watcherMid });
    expect(inactive.active).toBe(false);
    expect(inactive.items).toEqual([]);
    expect(inactive.text).toBeNull();

    // Lower tail for watcher
    const watcherLow = makeMonthlySeries(2021, 11, [
      ...Array.from({ length: 59 }, (_, i) => 40 + (i % 20)),
      20,
    ]);
    const lowRes = crowdMood({ cot: cotMid, watcher: watcherLow });
    expect(lowRes.active).toBe(true);
    expect(lowRes.items).toHaveLength(1);
    expect(lowRes.items[0].id).toBe("watcher");
    expect(lowRes.items[0].side).toBe("下");
    expect(lowRes.items[0].percentile).toBeLessThanOrEqual(10);
    expect(lowRes.text).toContain("景況感");
    expect(lowRes.text).toContain("下寄り");
  });

  it("returns inactive when series are empty or have fewer than 10 samples", () => {
    const tiny = makeWeeklySeries("2026-01-06", [1, 2, 3, 4, 5, 100]);
    const res = crowdMood({ cot: tiny, watcher: [] });
    expect(res.active).toBe(false);
    expect(res.text).toBeNull();
  });
});

describe("crowdCounterExample", () => {
  it("computes look-ahead-free continuation ratio for weekly series with n >= 20", () => {
    // 450 weeks (~8.6 years): steadily rising trend so every week after 3y warmup is at top of its trailing 5y window,
    // and 13 weeks later it is ALWAYS strictly higher -> continuedPct = 100%.
    const steadyUp = makeWeeklySeries(
      "2018-01-02",
      Array.from({ length: 450 }, (_, i) => i),
    );
    const resUp = crowdCounterExample(steadyUp, {
      windowYears: 5,
      tailPct: 10,
      horizonWeeks: 13,
    });
    expect(resUp.enough).toBe(true);
    expect(resUp.n).toBeGreaterThanOrEqual(20);
    expect(resUp.continuedPct).toBe(100);
    expect(resUp.word).toContain("100%");
    expect(resUp.word).toContain(`n=${resUp.n}`);
    expect(resUp.word).toContain("将来を示すものではありません");
  });

  it("does not look ahead when classifying earlier tail observations", () => {
    // Build a monthly series of 120 months (10 years):
    // Months 0..71: alternating 40..60 (baseline)
    // Months 72..95 (24 months): 70 + k (all strictly above trailing 5y distribution -> upper tail, and 3 months later higher)
    // Months 96..119: either flat 95 (case A) or gigantic 10000 (case B)
    const base = [
      ...Array.from({ length: 72 }, (_, i) => 40 + (i % 21)),
      ...Array.from({ length: 24 }, (_, i) => 70 + i),
    ];
    const seriesA = makeMonthlySeries(2016, 1, [
      ...base,
      ...Array.from({ length: 24 }, () => 95),
    ]);
    const seriesB = makeMonthlySeries(2016, 1, [
      ...base,
      ...Array.from({ length: 24 }, () => 10_000),
    ]);

    // Evaluate only up to month 95 (prefix) vs full series:
    // Because classification is look-ahead-free, the first 93 months must produce identical tail classifications.
    const prefixA = crowdCounterExample(seriesA.slice(0, 96), {
      windowYears: 5,
      tailPct: 10,
      horizonMonths: 3,
    });
    const prefixB = crowdCounterExample(seriesB.slice(0, 96), {
      windowYears: 5,
      tailPct: 10,
      horizonMonths: 3,
    });
    expect(prefixA.enough).toBe(true);
    expect(prefixA.n).toBe(prefixB.n);
    expect(prefixA.continuedPct).toBe(prefixB.continuedPct);

    // And if we add a single extreme spike AFTER the horizon of the 72..92 tail points (at index 119),
    // the count for indices <= 92 cannot shrink (unlike a look-ahead global percentile which would stop calling 70..93 a tail!).
    const fullB = crowdCounterExample(seriesB, {
      windowYears: 5,
      tailPct: 10,
      horizonMonths: 3,
    });
    expect(fullB.n).toBeGreaterThanOrEqual(prefixA.n);
  });

  it("returns enough:false and hides percentage when n < 20", () => {
    // Only 2 years of weekly data -> below 3y minimum window span -> n = 0
    const tooShort = makeWeeklySeries(
      "2025-01-07",
      Array.from({ length: 100 }, (_, i) => i),
    );
    const resShort = crowdCounterExample(tooShort, {
      windowYears: 5,
      tailPct: 10,
      horizonWeeks: 13,
    });
    expect(resShort.enough).toBe(false);
    expect(resShort.n).toBe(0);
    expect(resShort.continuedPct).toBeNull();
    expect(resShort.word).toBe("例が少ない（n=0）");

    // 4 years of monthly data with only a few tail points (< 20)
    const fewTails = makeMonthlySeries(2022, 1, [
      ...Array.from({ length: 42 }, (_, i) => 50 + (i % 5)),
      80,
      81,
      82,
      83,
      84,
      85,
    ]);
    const resFew = crowdCounterExample(fewTails, {
      windowYears: 5,
      tailPct: 10,
      horizonMonths: 3,
    });
    expect(resFew.enough).toBe(false);
    expect(resFew.n).toBeGreaterThan(0);
    expect(resFew.n).toBeLessThan(20);
    expect(resFew.continuedPct).toBeNull();
    expect(resFew.word).toBe(`例が少ない（n=${resFew.n}）`);
  });
});

describe("HEURISTIC_TAGS", () => {
  it("defines concise tags, terms, explanations, and counter-situations for all 8 hero rows", () => {
    const expectedIds: HeroRowId[] = [
      "weather",
      "usdjpy",
      "koyomi-events",
      "rates",
      "cot-jpy",
      "watcher",
      "cpi",
      "housing",
    ];
    expect(Object.keys(HEURISTIC_TAGS).sort()).toEqual([...expectedIds].sort());

    for (const id of expectedIds) {
      const entry = HEURISTIC_TAGS[id];
      expect(entry.tag.length).toBeGreaterThan(0);
      expect(entry.tag.length).toBeLessThanOrEqual(12);
      expect(entry.term.length).toBeGreaterThan(0);
      expect(entry.explain.length).toBeGreaterThan(0);
      expect(entry.whenItMisleads.length).toBeGreaterThan(0);

      const formatted = formatHeuristicLabel(id);
      expect(formatted).toBe(`${entry.tag}（${entry.term}）`);
    }
  });
});

describe("forbidden wording & constraints audit", () => {
  it("contains zero forbidden words, no use client, and no localStorage across new source files and generated outputs", () => {
    const files = [
      CPI_HEADLINE_SRC,
      ...fs
        .readdirSync(BEHAVIOR_SRC_DIR)
        .filter((f) => f.endsWith(".ts"))
        .map((f) => path.join(BEHAVIOR_SRC_DIR, f)),
    ];

    const extraForbidden = ["use client", "localStorage", "api_key", "apikey"];
    for (const file of files) {
      const src = fs.readFileSync(file, "utf8");
      for (const word of FORBIDDEN_WORDS) {
        expect(
          src,
          `${path.basename(file)} must not contain "${word}"`,
        ).not.toContain(word);
      }
      const lower = src.toLowerCase();
      for (const word of extraForbidden) {
        expect(
          lower,
          `${path.basename(file)} must not contain "${word}"`,
        ).not.toContain(word.toLowerCase());
      }
    }

    // Also audit generated runtime strings across all behavioral functions
    const outputs: string[] = [
      moneyHalfLife(2.3).word,
      moneyHalfLife(0.5).word,
      moneyHalfLife(0).word,
      moneyHalfLife(-1).word,
      moneyHalfLife(null).word,
      realRate({
        nominalPct: 1.5,
        nominalDate: "2026-12-04",
        cpiYoyPct: 2.3,
        cpiDate: "2026-10-01",
      }).word,
      realRate({
        nominalPct: 3.0,
        nominalDate: "2026-12-04",
        cpiYoyPct: 1.5,
        cpiDate: "2026-10-01",
      }).word,
      waitCost({ amountYen: 300_000, yoyPct: 2.3 }).word,
      waitCost({ amountYen: 300_000, yoyPct: -1 }).word,
      waitCost({ amountYen: 300_000, yoyPct: 0 }).word,
      ...Object.values(HEURISTIC_TAGS).flatMap((t) => [
        t.tag,
        t.term,
        t.explain,
        t.whenItMisleads,
      ]),
    ];

    for (const text of outputs) {
      for (const word of FORBIDDEN_WORDS) {
        expect(
          text,
          `output must not contain "${word}": ${text}`,
        ).not.toContain(word);
      }
    }
  });
});
