import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  appraiseFromStats,
  binIndex,
  candidatesNearby,
  histogramPercentile,
  histogramRatioBelow,
  periodLabel,
  type AppraisalStats,
} from "@/utils/appraisalStats";
import { continuousPercentile } from "@/utils/continuousPercentile";
import generatedStats from "@/data/appraisalStats.json";

const stats: AppraisalStats = {
  source: "国土交通省 不動産情報ライブラリ（成約価格情報）",
  period: { fromYear: 2024, fromQuarter: 1, toYear: 2026, toQuarter: 2 },
  createdAt: "2026-12-06",
  count: 100,
  bin: { min: 10_000, base: 1.08, maxIndex: 50 },
  areaBands: [
    "0〜30㎡",
    "30〜50㎡",
    "50〜70㎡",
    "70〜100㎡",
    "100〜150㎡",
    "150㎡〜",
  ],
  ageBandYears: 5,
  rows: [
    [
      "700:2800",
      400,
      2,
      100,
      2024,
      2026,
      [
        [5, 50],
        [6, 50],
      ],
    ],
  ],
};
const subject = {
  lat: 35,
  lon: 1400 / 10,
  areaSqm: 65,
  builtYear: 2002,
  askingPrice: 1_000_000,
};

describe("appraisalStats", () => {
  it("対数ビンに値を入れる", () => expect(binIndex(10_000 * 1.08)).toBe(1));
  it("3×3 区画の中古マンション件数を数える", () => {
    const nearbyStats = {
      ...stats,
      rows: [
        ["700:2800", 400, 2, 9, 2024, 2026, [[5, 9]]],
        ["701:2801", 400, 2, 4, 2024, 2026, [[5, 4]]],
        ["702:2802", 400, 2, 20, 2024, 2026, [[5, 20]]],
      ] as AppraisalStats["rows"],
    };
    expect(candidatesNearby(subject, nearbyStats)).toBe(13);
  });
  it("area label and quarter period text are correct", () => {
    expect(stats.areaBands.at(-1)).toBe("150㎡〜");
    expect(periodLabel(stats.period)).toBe(
      "2024 年第1四半期〜2026 年第2四半期",
    );
  });
  it("histogram quantiles and ratioBelow track continuous raw data", () => {
    const values = Array.from(
      { length: 500 },
      (_, i) => 30_000 * Math.exp((((i * 7919) % 997) / 997) * 3),
    );
    const hist = new Map<number, number>();
    for (const value of values) {
      const bin = binIndex(value);
      hist.set(bin, (hist.get(bin) ?? 0) + 1);
    }
    for (const p of [0.25, 0.5, 0.75]) {
      const estimated = histogramPercentile(hist, values.length, p);
      const actual = continuousPercentile(values, p)!;
      expect(Math.abs(estimated / actual - 1)).toBeLessThanOrEqual(0.045);
    }
    const threshold = continuousPercentile(values, 0.63)!;
    const actualRatio =
      values.filter((value) => value < threshold).length / values.length;
    expect(
      Math.abs(histogramRatioBelow(hist, threshold) - actualRatio),
    ).toBeLessThanOrEqual(0.045);
  });
  it("ビンを合算し、四分位と売出価格の位置を返す", () => {
    const result = appraiseFromStats(subject, stats);
    expect(result).not.toBeNull();
    expect(result?.n).toBe(100);
    expect(result?.perSqm.p25).toBeLessThan(result!.perSqm.median);
    expect(result?.perSqm.median).toBeLessThan(result!.perSqm.p75);
    expect(result?.asking?.ratioBelow).toBeGreaterThan(0);
    expect(result?.asking?.ratioBelow).toBeLessThan(1);
  });
  it("5件未満なら null、20件未満なら注意フラグ", () => {
    expect(
      appraiseFromStats(subject, {
        ...stats,
        rows: [["700:2800", 400, 2, 4, 2024, 2026, [[40, 4]]]],
      }),
    ).toBeNull();
    const result = appraiseFromStats(subject, {
      ...stats,
      rows: [["700:2800", 400, 2, 8, 2024, 2026, [[40, 8]]]],
    });
    expect(result?.lowSample).toBe(true);
  });
  it("条件を緩めて5件に届いた段を使う", () => {
    const result = appraiseFromStats(subject, {
      ...stats,
      rows: [
        ["700:2800", 400, 2, 4, 2024, 2025, [[5, 4]]],
        ["700:2800", 404, 2, 4, 2025, 2026, [[6, 4]]],
      ],
    });
    expect(result?.n).toBe(8);
    expect(result?.tierLabel).toContain("1980〜2024年築");
    expect(result?.tierLabel).toContain("30〜100㎡");
  });
  it("データの出典と期間を JSON に含め、route が Prisma を読み込まない", () => {
    const route = readFileSync(
      "src/app/api/relocation/appraisal/route.ts",
      "utf8",
    );
    expect(stats.source).toContain("国土交通省");
    expect(stats.period.fromYear).toBeLessThanOrEqual(stats.period.toYear);
    expect(generatedStats.source).toContain("国土交通省");
    expect(generatedStats.period.fromYear).toBeLessThanOrEqual(
      generatedStats.period.toYear,
    );
    expect(route).not.toContain("prisma");
    expect(route).toContain("appraisalStats.json");
  });
});
