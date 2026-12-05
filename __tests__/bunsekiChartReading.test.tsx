import fs from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ChartReadingSection } from "@/components/bunseki/ChartReadingSection";
import { addDays, isWeekday } from "@/lib/bunseki/anomalyRules";
import {
  BACKTEST_SECTION_HEADING,
  buildChartReadingData,
  CHART_READING_METHOD_LINE,
  READING_SERIES_ORDER,
} from "@/lib/bunseki/chart";
import type { Obs } from "@/lib/bunseki/marketTypes";
import type { WeatherDay } from "@/lib/bunseki/weatherHistory";

const ROOT = process.cwd();

const FORBIDDEN_WORDS = [
  "買い",
  "売り",
  "チャンス",
  "予測",
  "見込み",
  "でしょう",
  "目標",
  "おすすめ",
];

function makeWeekdayObs(
  from: string,
  to: string,
  fn: (idx: number) => number,
): Obs[] {
  const out: Obs[] = [];
  let idx = 0;
  for (let cur = from; cur <= to; cur = addDays(cur, 1)) {
    if (!isWeekday(cur)) continue;
    out.push({ date: cur, value: fn(idx) });
    idx += 1;
  }
  return out;
}

function makeWeeklyObs(
  from: string,
  to: string,
  fn: (idx: number) => number,
): Obs[] {
  const out: Obs[] = [];
  let idx = 0;
  for (let cur = from; cur <= to; cur = addDays(cur, 7)) {
    out.push({ date: cur, value: fn(idx) });
    idx += 1;
  }
  return out;
}

function makeMonthlyObs(
  fromYear: number,
  months: number,
  fn: (idx: number) => number,
): Obs[] {
  const out: Obs[] = [];
  for (let i = 0; i < months; i++) {
    const y = fromYear + Math.floor(i / 12);
    const m = (i % 12) + 1;
    out.push({
      date: `${y}-${String(m).padStart(2, "0")}-28`,
      value: fn(i),
    });
  }
  return out;
}

function makeWeather(from: string, to: string): WeatherDay[] {
  const out: WeatherDay[] = [];
  let idx = 0;
  for (let cur = from; cur <= to; cur = addDays(cur, 1)) {
    const m = Number(cur.slice(5, 7));
    const seasonal = 15 + 10 * Math.sin(((m - 4) / 12) * Math.PI * 2);
    out.push({
      date: cur,
      tempMean: Number((seasonal + Math.sin(idx * 0.4) * 3).toFixed(1)),
      tempMax: Number((seasonal + 5).toFixed(1)),
      tempMin: Number((seasonal - 5).toFixed(1)),
      precip: 0,
    });
    idx += 1;
  }
  return out;
}

describe("buildChartReadingData & ChartReadingSection", () => {
  const today = "2026-12-05";
  const from5y = "2021-10-01";

  const usdjpy = makeWeekdayObs(
    from5y,
    "2026-12-04",
    (i) => 130 + i * 0.02 + Math.sin(i * 0.35) * 4,
  );
  const us10y = makeWeekdayObs(
    from5y,
    "2026-12-04",
    (i) => 3.5 + Math.sin(i * 0.22) * 0.45,
  );
  const jp10y = makeWeekdayObs(
    from5y,
    "2026-12-04",
    (i) => 0.8 + i * 0.0005 + Math.cos(i * 0.18) * 0.08,
  );
  const cotJpy = makeWeeklyObs(
    from5y,
    "2026-12-01",
    (i) => -15 + Math.sin(i * 0.35) * 18,
  );
  const weatherDays = makeWeather(from5y, "2026-12-04");
  const watcherPoints = makeMonthlyObs(
    2021,
    60,
    (i) => 48 + Math.sin(i * 0.4) * 5,
  );

  it("builds reading data for all 6 series with frequency clamping, MTF alignment, and n>=20 vs n<20 backtest formatting", () => {
    const data = buildChartReadingData({
      todayJst: today,
      tf: "d",
      city: "東京",
      watcherRegionLabel: "南関東",
      usdjpy,
      us10y,
      jp10y,
      cotJpy,
      weatherDays,
      watcherPoints,
    });

    expect(data.selectedTf).toBe("d");
    expect(data.series.map((s) => s.id)).toEqual(READING_SERIES_ORDER);

    const byId = new Map(data.series.map((s) => [s.id, s]));

    // Frequency clamping
    expect(byId.get("usdjpy")!.effectiveTf).toBe("d");
    expect(byId.get("cot-jpy")!.effectiveTf).toBe("w");
    expect(byId.get("watcher")!.effectiveTf).toBe("m");

    // MTF entries: daily gets d/w/m, weekly gets w/m only, monthly gets m only
    expect(byId.get("usdjpy")!.mtfEntries.map((e) => e.tf)).toEqual([
      "d",
      "w",
      "m",
    ]);
    expect(byId.get("cot-jpy")!.mtfEntries.map((e) => e.tf)).toEqual([
      "w",
      "m",
    ]);
    expect(byId.get("cot-jpy")!.mtfText).toContain("週・月のみ");
    expect(byId.get("watcher")!.mtfEntries.map((e) => e.tf)).toEqual(["m"]);

    // Backtest: oscillating daily series has shapes with n>=20; monthly watcher has n<20
    const usdjpyBt = byId.get("usdjpy")!.backtest;
    expect(usdjpyBt).toHaveLength(6);
    const okRows = usdjpyBt.filter((r) => r.ok);
    expect(okRows.length).toBeGreaterThan(0);
    for (const row of okRows) {
      expect(row.n).toBeGreaterThanOrEqual(20);
      expect(row.pastRateText).toMatch(/^上昇 \d+%（\d+件）$/);
      expect(row.medianText).toMatch(/^[+−]?\d+\.\d%$/);
    }

    const watcherBt = byId.get("watcher")!.backtest;
    expect(watcherBt.every((r) => !r.ok)).toBe(true);
    for (const row of watcherBt) {
      expect(row.pastRateText).toBeNull();
      expect(row.medianText).toBeNull();
    }
  });

  it("renders closed #chart-reading details with all 5 sections, no numbers on n<20 rows, no forbidden words, no green/red, and no horizontal-scroll wrapper", () => {
    const data = buildChartReadingData({
      todayJst: today,
      tf: "d",
      city: "東京",
      watcherRegionLabel: "南関東",
      usdjpy,
      us10y,
      jp10y,
      cotJpy,
      weatherDays,
      watcherPoints,
    });
    const html = renderToStaticMarkup(<ChartReadingSection data={data} />);

    // Closed by default
    expect(html).toContain('<details id="chart-reading"');
    expect(html).not.toMatch(/<details\b[^>]*\bopen(?:\s|>|=)/);

    // Required headings and copy
    expect(html).toContain("チャートの読み方（足と手法）");
    expect(html).toContain("1. 足について");
    expect(html).toContain("2. 系列ごとの手法の表");
    expect(html).toContain("3. 複数の足の一致");
    expect(html).toContain("4. 答え合わせ");
    expect(html).toContain("6. 流れが変わった時期");
    expect(html).toContain("7. 扇形の比較");
    expect(html).toContain('data-chart-reading-table="changepoints"');
    expect(html).toContain('data-chart-reading-table="fan-comparison"');
    expect(html).toContain('data-reading-fan-series="usdjpy"');
    expect(html).toContain('data-reading-fan-series="us10y"');
    expect(html).toContain('data-reading-fan-series="jp10y"');
    expect(html).toContain('data-fan-winner-label="true"');
    expect(data.changePoints).toHaveLength(6);
    expect(data.fanComparisons).toHaveLength(3);
    for (const fc of data.fanComparisons) {
      expect(fc.winner === "quantile" || fc.winner === "garch").toBe(true);
      expect(fc.quantileCov).not.toBeNull();
      expect(fc.garchCov).not.toBeNull();
    }
    expect(html).toContain(BACKTEST_SECTION_HEADING);
    expect(html).toContain("過去の割合（n件）");
    expect(html).toContain(CHART_READING_METHOD_LINE);
    expect(html).toContain("終値から作成");
    expect(html).toContain("分足・時間足は市場では作らず");

    // Every n<20 row renders ONLY 「例が少ない」 in its result cell (zero numbers)
    const insuffCells = Array.from(
      html.matchAll(
        /<td[^>]*data-backtest-insufficient="true"[^>]*>([^<]*)<\/td>/g,
      ),
      (m) => m[1],
    );
    expect(insuffCells.length).toBeGreaterThan(0);
    for (const cellText of insuffCells) {
      expect(cellText).toBe("例が少ない");
      expect(cellText).not.toMatch(/\d/);
    }

    // No forbidden words
    const plain = html.replace(/<[^>]+>/g, " ");
    for (const word of FORBIDDEN_WORDS) {
      expect(plain, `must not contain "${word}"`).not.toContain(word);
    }

    // No green/red classes or hex
    expect(html).not.toMatch(
      /emerald|rose-|red-\d|green-|theme-good|theme-bad|#15803d|#b91c1c/,
    );

    // No horizontal scroll wrappers or wide min-width tables (375px safe)
    expect(html).not.toContain("overflow-x-auto");
    expect(html).not.toMatch(/min-w-\[\d+px\]/);
  });

  it("handles missing series gracefully with 取得できませんでした", () => {
    const data = buildChartReadingData({
      todayJst: today,
      tf: "d",
      city: "東京",
      watcherRegionLabel: "南関東",
    });
    expect(data.series.every((s) => !s.available)).toBe(true);
    const html = renderToStaticMarkup(<ChartReadingSection data={data} />);
    expect(html).toContain("取得できませんでした");
  });

  it("keeps reading.ts and ChartReadingSection.tsx pure (no 'use client', no browser globals, no fetch, no <10px text)", () => {
    for (const rel of [
      "src/lib/bunseki/chart/reading.ts",
      "src/components/bunseki/ChartReadingSection.tsx",
    ]) {
      const src = fs.readFileSync(path.join(ROOT, rel), "utf8");
      expect(src).not.toContain("use client");
      expect(src).not.toMatch(/\bwindow\./);
      expect(src).not.toMatch(/\bdocument\./);
      expect(src).not.toMatch(/\bfetch\s*\(/);
      for (const m of src.matchAll(/text-\[(\d+)px\]/g)) {
        expect(Number(m[1])).toBeGreaterThanOrEqual(10);
      }
    }
  });
});
