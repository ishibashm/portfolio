import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { addDays } from "@/lib/bunseki/anomalyRules";
import {
  BACKTEST_NOTE,
  BACKTEST_SHAPE_ORDER,
  backtestShapes,
  barFan,
  bbState,
  indicatorSummary,
  KEY_LEVELS_LABEL,
  maRegime,
  mtfAlignment,
  rsiWord,
  TF_LABEL,
} from "@/lib/bunseki/chart";
import type { DatePoint } from "@/lib/bunseki/correlation";

const CHART_SRC_DIR = path.join(
  __dirname,
  "..",
  "src",
  "lib",
  "bunseki",
  "chart",
);

const FORBIDDEN_WORDS = [
  "買い",
  "売り",
  "チャンス",
  "買い時",
  "売り時",
  "おすすめ",
  "予測",
  "見込み",
  "でしょう",
  "目標",
  "上がる見込み",
];

function makeDailyFromValues(
  values: readonly number[],
  start = "2022-01-01",
): DatePoint[] {
  return values.map((value, i) => ({
    date: addDays(start, i),
    value,
  }));
}

describe("bunseki chart backtest", () => {
  it("exports the exact BACKTEST_NOTE disclaimer", () => {
    expect(BACKTEST_NOTE).toBe(
      "過去の値動きの説明で、将来を示すものではありません。",
    );
  });

  it("counts only the first bar of each episode and returns ok:false when n < 20", () => {
    // Smooth steady rise: RSI stays 100 for 100 consecutive bars -> ONLY 1 rsiHigh episode!
    const steadyRise = makeDailyFromValues(
      Array.from({ length: 120 }, (_, i) => 100 + i),
    );
    const res = backtestShapes({
      closes: steadyRise,
      tf: "d",
      kind: "pct",
      horizonBars: 20,
      lookbackYears: 5,
    });

    expect(res.map((r) => r.shape)).toEqual([...BACKTEST_SHAPE_ORDER]);

    const rsiHigh = res.find((r) => r.shape === "rsiHigh")!;
    expect(rsiHigh.n).toBe(1);
    expect(rsiHigh.ok).toBe(false);
    expect(rsiHigh.upRatio).toBeNull();
    expect(rsiHigh.median).toBeNull();
    expect(rsiHigh.p25).toBeNull();
    expect(rsiHigh.p75).toBeNull();
    expect(rsiHigh.text).toBe("例が少ない");
  });

  it("matches hand calculation for episode count, upRatio, median, and quartiles on periodic spikes", () => {
    // Construct a controlled daily series with 25 repeated BB-upper-out episodes.
    // Cycle length = 26 bars:
    //   offsets 0..19: alternating 100.1 / 99.9 (20 bars -> mean 100, sd 0.1, upper 100.2)
    //   offset 20: 105.0 (1st bar > upper -> EPISODE START!)
    //   offset 21: 106.0 (2nd consecutive bar > upper -> NOT counted!)
    //   offsets 22..25:
    //     - cycles 0..14 (15 cycles): 107, 108, 109, 110.25 (stays continuously above upper; +5% / +5.25 at +5 bars)
    //     - cycles 15..24 (10 cycles): 104, 103.5, 103, 102.9 (drops inside band; -2% / -2.10 at +5 bars)
    const vals: number[] = [];
    for (let c = 0; c < 25; c++) {
      for (let k = 0; k < 20; k++) {
        vals.push(k % 2 === 0 ? 100.1 : 99.9);
      }
      vals.push(105.0); // offset 20: episode start
      vals.push(106.0); // offset 21: consecutive bar above upper (must not count)
      if (c < 15) {
        vals.push(107.0, 108.0, 109.0, 110.25); // offsets 22..25
      } else {
        vals.push(104.0, 103.5, 103.0, 102.9); // offsets 22..25
      }
    }
    // Add 20 calm trailing bars so no extra episode is triggered at the end
    for (let k = 0; k < 20; k++) {
      vals.push(100.0);
    }

    const closes = makeDailyFromValues(vals, "2024-01-01");
    const pctRes = backtestShapes({
      closes,
      tf: "d",
      kind: "pct",
      horizonBars: 5,
      lookbackYears: 5,
    });
    const bbUpPct = pctRes.find((r) => r.shape === "bbUpperOut")!;
    expect(bbUpPct.ok).toBe(true);
    expect(bbUpPct.n).toBe(25);
    // 15 of 25 cycles have +5% (>0), 10 have -2% (<0)
    expect(bbUpPct.upRatio).toBeCloseTo(15 / 25, 8);
    // Sorted 25 values: indices 0..9 = -0.02, indices 10..24 = +0.05
    // p25 at pos 6 -> -0.02, median at pos 12 -> +0.05, p75 at pos 18 -> +0.05
    expect(bbUpPct.p25).toBeCloseTo(-0.02, 8);
    expect(bbUpPct.median).toBeCloseTo(0.05, 8);
    expect(bbUpPct.p75).toBeCloseTo(0.05, 8);
    expect(bbUpPct.text).toBe(
      "過去5年でこの形が出た後5本の変化：n=25、上昇の割合 60%、中央値 +5.0%",
    );

    const diffRes = backtestShapes({
      closes,
      tf: "d",
      kind: "diff",
      horizonBars: 5,
      lookbackYears: 5,
    });
    const bbUpDiff = diffRes.find((r) => r.shape === "bbUpperOut")!;
    expect(bbUpDiff.ok).toBe(true);
    expect(bbUpDiff.n).toBe(25);
    expect(bbUpDiff.upRatio).toBeCloseTo(0.6, 8);
    expect(bbUpDiff.p25).toBeCloseTo(-2.1, 8);
    expect(bbUpDiff.median).toBeCloseTo(5.25, 8);
    expect(bbUpDiff.p75).toBeCloseTo(5.25, 8);
    expect(bbUpDiff.text).toBe(
      "過去5年でこの形が出た後5本の変化：n=25、上昇の割合 60%、中央値 +5.25",
    );
  });

  it("produces zero forbidden words across all chart module copy and source files", () => {
    const sampleCloses = makeDailyFromValues(
      Array.from({ length: 400 }, (_, i) => 100 + Math.sin(i * 0.25) * 15),
      "2025-01-01",
    );

    const texts: string[] = [
      ...Object.values(TF_LABEL),
      KEY_LEVELS_LABEL,
      BACKTEST_NOTE,
      rsiWord(80),
      rsiWord(50),
      rsiWord(20),
    ];

    const regime = maRegime(sampleCloses, 5, 20, "d");
    if (regime) texts.push(regime.direction, regime.text);

    const bb = bbState(sampleCloses);
    if (bb) texts.push(bb.state, bb.text);

    const mtf1 = mtfAlignment({
      daily: "上向き",
      weekly: "上向き",
      monthly: "上向き",
    });
    const mtf2 = mtfAlignment({
      daily: "下向き",
      weekly: "下向き",
      monthly: null,
    });
    const mtf3 = mtfAlignment({
      daily: "上向き",
      weekly: "下向き",
      monthly: "横ばい",
    });
    for (const m of [mtf1, mtf2, mtf3]) {
      if (m) texts.push(m.text);
    }

    const summary = indicatorSummary(sampleCloses, "d", "pct");
    if (summary.shortWord) texts.push(summary.shortWord);

    const bt = backtestShapes({
      closes: sampleCloses,
      tf: "d",
      kind: "pct",
      horizonBars: 20,
      lookbackYears: 5,
    });
    for (const item of bt) {
      texts.push(item.label, item.text);
    }

    // Exercise barFan as well
    const fan = barFan({
      closes: sampleCloses,
      kind: "pct",
      tf: "d",
      todayJst: sampleCloses[sampleCloses.length - 1].date,
    });
    expect(fan).not.toBeNull();

    for (const text of texts) {
      for (const word of FORBIDDEN_WORDS) {
        expect(text, `text="${text}"`).not.toContain(word);
      }
    }

    // Check every source file under src/lib/bunseki/chart/ (including comments)
    const files = fs
      .readdirSync(CHART_SRC_DIR)
      .filter((f) => f.endsWith(".ts") || f.endsWith(".tsx"));
    expect(files.length).toBeGreaterThanOrEqual(4);

    for (const file of files) {
      const content = fs.readFileSync(path.join(CHART_SRC_DIR, file), "utf8");
      for (const word of FORBIDDEN_WORDS) {
        expect(content, `file=${file}`).not.toContain(word);
      }
      expect(content, `file=${file}`).not.toContain("use client");
      expect(content, `file=${file}`).not.toMatch(/\bwindow\./);
      expect(content, `file=${file}`).not.toMatch(/\bdocument\./);
      expect(content, `file=${file}`).not.toMatch(/\bfetch\s*\(/);
    }
  });
});
