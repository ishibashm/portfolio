import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { addDays, isWeekday } from "@/lib/bunseki/anomalyRules";
import { parseCabinetWatcherXlsx } from "@/lib/bunseki/cabinetWatcher";
import { buildCpiItemsData, parseCpiCsv } from "@/lib/bunseki/cpiItems";
import {
  buildHeroRows,
  EVENT_AVG_LABEL,
  HERO_NOTE,
  type HeroRow,
} from "@/lib/bunseki/hero";
import { decodeShiftJis } from "@/lib/bunseki/marketParsers";
import type { Obs } from "@/lib/bunseki/marketTypes";
import { parseMlitHousingXlsx } from "@/lib/bunseki/mlitHousing";
import type { WeatherDay } from "@/lib/bunseki/weatherHistory";

const FIXTURES_DIR = path.join(__dirname, "fixtures", "bunseki");
const HERO_SRC_DIR = path.join(
  __dirname,
  "..",
  "src",
  "lib",
  "bunseki",
  "hero",
);

const FORBIDDEN_WORDS = [
  "予測",
  "見込み",
  "買い時",
  "売り時",
  "おすすめ",
  "でしょう",
  "目標",
];

function readFixture(name: string): Buffer {
  return fs.readFileSync(path.join(FIXTURES_DIR, name));
}

function readFixtureArrayBuffer(name: string): ArrayBuffer {
  const buf = readFixture(name);
  return buf.buffer.slice(
    buf.byteOffset,
    buf.byteOffset + buf.byteLength,
  ) as ArrayBuffer;
}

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

function makeDailyWeather(from: string, to: string): WeatherDay[] {
  const out: WeatherDay[] = [];
  let idx = 0;
  for (let cur = from; cur <= to; cur = addDays(cur, 1)) {
    const m = Number(cur.slice(5, 7));
    const seasonal = 15 + 10 * Math.sin(((m - 4) / 12) * Math.PI * 2);
    out.push({
      date: cur,
      tempMean: Number((seasonal + (idx % 3) - 1).toFixed(1)),
      tempMax: Number((seasonal + 4).toFixed(1)),
      tempMin: Number((seasonal - 4).toFixed(1)),
      precip: idx % 5 === 0 ? 3.5 : 0,
    });
    idx += 1;
  }
  return out;
}

function collectRowTexts(row: HeroRow): string[] {
  const texts: string[] = [row.label, row.today.valueText];
  if (row.subLabel) texts.push(row.subLabel);
  if (row.today.word) texts.push(row.today.word);
  if (row.today.position) texts.push(row.today.position.word);
  if (row.today.indicatorShortWord) texts.push(row.today.indicatorShortWord);
  if (row.today.fanVolatilityWord) texts.push(row.today.fanVolatilityWord);
  if (row.today.regime) {
    texts.push(
      row.today.regime.trend,
      row.today.regime.vol,
      row.today.regime.text,
    );
  }
  if (row.relation) texts.push(row.relation);
  for (const s of row.series ?? []) {
    texts.push(s.label, s.shortLabel, s.today.valueText);
    if (s.today.word) texts.push(s.today.word);
    if (s.today.position) texts.push(s.today.position.word);
    if (s.today.indicatorShortWord) texts.push(s.today.indicatorShortWord);
    if (s.today.fanVolatilityWord) texts.push(s.today.fanVolatilityWord);
    if (s.today.regime) {
      texts.push(s.today.regime.trend, s.today.regime.vol, s.today.regime.text);
    }
    if (s.relation) texts.push(s.relation);
  }
  for (const m of row.marks ?? []) texts.push(m.label);
  for (const f of row.flags ?? []) texts.push(f.label);
  for (const b of row.beyond ?? []) texts.push(b.label);
  if (row.eventOverlay?.reason) texts.push(row.eventOverlay.reason);
  if (row.eventOverlay?.event.label) texts.push(row.eventOverlay.event.label);
  return texts;
}

describe("bunseki hero rows", () => {
  const today = "2026-12-05";
  const from5y = "2021-11-01";
  const fetchedAt = "2026-12-05T03:00:00.000Z";

  // Build strongly correlated USDJPY and US10Y over 5y so relation triggers cleanly
  const usdjpy = makeWeekdayObs(
    from5y,
    "2026-12-04",
    (i) => 120 + i * 0.02 + Math.sin(i * 0.25) * 3,
  );
  const us10y = makeWeekdayObs(
    from5y,
    "2026-12-04",
    (i) => 2.5 + i * 0.001 + Math.sin(i * 0.25) * 0.25,
  );
  const jp10y = makeWeekdayObs(
    from5y,
    "2026-12-04",
    (i) => 0.5 + i * 0.0005 + Math.cos(i * 0.13) * 0.05,
  );
  const cotJpy = makeWeeklyObs(
    from5y,
    "2026-12-01",
    (i) => -20 + Math.sin(i * 0.3) * 15,
  );
  const weatherDays = makeDailyWeather(from5y, "2026-12-04");

  const watcher = parseCabinetWatcherXlsx(
    readFixture("cabinet-watcher-sa-sample.xlsx"),
    fetchedAt,
  );
  const mlitBase = parseMlitHousingXlsx(
    readFixture("mlit-housing-sample.xlsx"),
    "https://www.mlit.go.jp/totikensangyo/content/001473668.xlsx",
    fetchedAt,
  );
  const cpi20 = parseCpiCsv(
    decodeShiftJis(readFixtureArrayBuffer("cpi-2020-sample.csv")),
    2020,
  );
  const cpi25 = parseCpiCsv(
    decodeShiftJis(readFixtureArrayBuffer("cpi-2025-sample.csv")),
    2025,
  );
  const cpi = buildCpiItemsData(cpi20, cpi25, fetchedAt);

  const result = buildHeroRows({
    todayJst: today,
    range: "1y",
    region: {
      prefCode: 23,
      prefName: "愛知県",
      city: "名古屋",
      watcherRegionKey: "tokai",
      watcherRegionLabel: "東海",
    },
    weatherDays,
    prefWeather: {
      city: "名古屋",
      areaName: "西部",
      prefectureCode: 23,
      today: { date: today, weather: "晴れ", min: 6, max: 14 },
      tomorrow: { date: "2026-12-06", weather: "曇り", min: 5, max: 12 },
    },
    usdjpy,
    us10y,
    jp10y,
    cotJpy,
    cabinetWatcher: { ok: true, data: watcher },
    cpiItems: { ok: true, data: cpi },
    mlitHousing: { ok: true, data: mlitBase },
  });

  it("exports the exact HERO_NOTE disclaimer", () => {
    expect(HERO_NOTE).toBe(
      "暦・方位・占星術は占い上の目安／市場・統計は投資助言ではありません／帯は過去の動きの幅で予測ではありません／相関は因果ではありません／テクニカル指標は過去の値動きの説明で、将来を示すものではありません",
    );
  });

  it("orders rows from top to bottom as specified (8 consolidated rows)", () => {
    expect(result.rows.map((r) => r.id)).toEqual([
      "weather",
      "usdjpy",
      "koyomi-events",
      "rates",
      "cot-jpy",
      "watcher",
      "cpi",
      "housing",
    ]);
  });

  it("builds weather row with observed points, forecast futurePoints, climatology seasonBand, and normal-range word", () => {
    const weather = result.rows[0];
    expect(weather.kind).toBe("line");
    expect(weather.label).toBe("名古屋の気温");
    expect((weather.points ?? []).length).toBeGreaterThan(300);
    expect(weather.futurePoints).toEqual([
      { date: "2026-12-05", value: 10 },
      { date: "2026-12-06", value: 8.5 },
    ]);
    expect(weather.seasonBand?.kind).toBe("climatology");
    expect(weather.today.valueText).toBe("6〜14℃");
    expect(["平年より高め", "平年並み", "平年より低め"]).toContain(
      weather.today.word,
    );
  });

  it("builds combined koyomi-events row with calendar marks (no 仏滅/赤口), astro marks, schedule flags, and beyond 確定申告", () => {
    const combined = result.rows.find((r) => r.id === "koyomi-events")!;
    expect(combined.kind).toBe("koyomi-events");
    expect(combined.label).toBe("暦と予定");

    const marks = combined.marks ?? [];
    expect(marks.length).toBeGreaterThan(0);

    // Calendar marks: include future marks, never emit 仏滅/赤口, lucky uses good tone
    expect(marks.some((m) => m.date > today)).toBe(true);
    for (const m of marks) {
      expect(m.label).not.toContain("仏滅");
      expect(m.label).not.toContain("赤口");
      expect(["good", "bad", "neutral"]).toContain(m.tone);
    }
    expect(
      marks.some((m) => m.tone === "good" && m.label.includes("大安")),
    ).toBe(true);

    // Astro marks: neutral tone for moon phases, setsuiri, mercury retrograde
    const astroKinds = new Set(marks.map((m) => m.kind));
    expect(astroKinds.has("newMoon")).toBe(true);
    expect(astroKinds.has("fullMoon")).toBe(true);
    expect(astroKinds.has("setsuiri")).toBe(true);
    expect(astroKinds.has("mercuryRetro")).toBe(true);
    for (const m of marks.filter(
      (x) => x.kind !== "lucky" && x.kind !== "doyou",
    )) {
      expect(m.tone).toBe("neutral");
    }

    // Schedule flags and beyond 確定申告
    const flags = combined.flags ?? [];
    expect(flags.some((f) => f.kind === "sq")).toBe(true);
    expect(
      flags.some((f) => f.kind === "yearEnd" && f.date === "2026-12-31"),
    ).toBe(true);
    expect(flags.some((f) => f.kind === "move")).toBe(true);

    const beyond = combined.beyond ?? [];
    const taxFiling = beyond.find((b) => b.label.includes("確定申告"));
    expect(taxFiling).toBeDefined();
    expect(taxFiling!.date).toBe("2027-02-16");
    expect(taxFiling!.daysUntil).toBe(73);

    // Right-hand summary includes calendar + astro + next schedule
    expect(combined.today.valueText).toContain("次は12/7 大雪");
    expect(combined.today.word).toMatch(/次：引越し \d+\/\d+（あと\d+日）/);
  });

  it("builds market rows and combined rates row with dual sub-series fans, positionWord+regimeWords, USDJPY eventOverlay, and 5y relations", () => {
    const usdjpyRow = result.rows.find((r) => r.id === "usdjpy")!;
    const ratesRow = result.rows.find((r) => r.id === "rates")!;
    const cotRow = result.rows.find((r) => r.id === "cot-jpy")!;

    expect(usdjpyRow.fan).not.toBeNull();
    expect(usdjpyRow.fan!.kind).toBe("pct");
    expect(usdjpyRow.eventOverlay).not.toBeNull();
    expect(usdjpyRow.eventOverlay!.ok).toBe(true);
    expect(usdjpyRow.eventOverlay!.label).toBe(EVENT_AVG_LABEL);
    expect(usdjpyRow.eventOverlay!.points.length).toBeGreaterThan(0);
    expect(usdjpyRow.today.position).toBeDefined();
    expect(usdjpyRow.today.regime).toBeDefined();

    // Combined rates row has us10y + jp10y sub-series with diff fans & summaries
    expect(ratesRow.kind).toBe("rates");
    expect(ratesRow.label).toBe("金利");
    expect(ratesRow.series).toHaveLength(2);
    const [usSub, jpSub] = ratesRow.series!;
    expect(usSub.id).toBe("us10y");
    expect(usSub.shortLabel).toBe("米");
    expect(usSub.fan).not.toBeNull();
    expect(usSub.fan!.kind).toBe("diff");
    expect(usSub.today.position).toBeDefined();
    expect(usSub.today.regime).toBeDefined();

    expect(jpSub.id).toBe("jp10y");
    expect(jpSub.shortLabel).toBe("日");
    expect(jpSub.fan).not.toBeNull();
    expect(jpSub.fan!.kind).toBe("diff");
    expect(jpSub.today.position).toBeDefined();
    expect(jpSub.today.regime).toBeDefined();

    expect(cotRow.fan).not.toBeNull();
    expect(cotRow.fan!.kind).toBe("diff");

    // Strong synthetic correlation between USDJPY and US10Y -> relation attached without numbers
    expect(usdjpyRow.relation).toBe("米国10年債と一緒に動きやすい");
    expect(ratesRow.relation).toBe("ドル円と一緒に動きやすい");
    expect(usdjpyRow.relation).not.toMatch(/0\.\d|n=|%/);
  });

  it("uses short monthly labels with concise region subLabels", () => {
    const aichiWatcher = result.rows.find((r) => r.id === "watcher")!;
    expect(aichiWatcher.label).toBe("景況感");
    expect(aichiWatcher.subLabel).toBe("東海");

    const cpiRow = result.rows.find((r) => r.id === "cpi")!;
    expect(cpiRow.label).toBe("物価");
    expect(cpiRow.subLabel).toBe("自動車CPI");

    const aichiHousing = result.rows.find((r) => r.id === "housing")!;
    expect(aichiHousing.label).toBe("マンション");
    expect(aichiHousing.subLabel).toBe("愛知");

    const mlitWithScopes = {
      ...mlitBase,
      byScope: {
        ...mlitBase.byScope,
        東京都: mlitBase.series.aichi,
        中国地方: mlitBase.series.national,
      },
    };

    const tokyoResult = buildHeroRows({
      todayJst: today,
      range: "3m",
      mlitHousing: { ok: true, data: mlitWithScopes },
    });
    const tokyoHousing = tokyoResult.rows.find((r) => r.id === "housing")!;
    expect(tokyoHousing.label).toBe("マンション");
    expect(tokyoHousing.subLabel).toBe("東京");

    const shimaneResult = buildHeroRows({
      todayJst: today,
      range: "3m",
      region: {
        prefCode: 32,
        prefName: "島根県",
        city: "松江",
        watcherRegionKey: "chugoku",
        watcherRegionLabel: "中国",
      },
      mlitHousing: { ok: true, data: mlitWithScopes },
    });
    const shimaneHousing = shimaneResult.rows.find((r) => r.id === "housing")!;
    expect(shimaneHousing.label).toBe("マンション");
    expect(shimaneHousing.subLabel).toBe("中国地方");
  });

  it("contains zero forbidden words across all generated row copy", () => {
    for (const row of result.rows) {
      const texts = collectRowTexts(row);
      for (const text of texts) {
        for (const word of FORBIDDEN_WORDS) {
          expect(text, `row=${row.id} text="${text}"`).not.toContain(word);
        }
      }
    }
  });

  it("keeps all src/lib/bunseki/hero files pure (no 'use client', no browser globals, no fetch)", () => {
    const files = fs
      .readdirSync(HERO_SRC_DIR)
      .filter((f) => f.endsWith(".ts") || f.endsWith(".tsx"));
    expect(files.length).toBeGreaterThanOrEqual(7);

    for (const file of files) {
      const content = fs.readFileSync(path.join(HERO_SRC_DIR, file), "utf8");
      expect(content).not.toContain("use client");
      expect(content).not.toMatch(/\bwindow\./);
      expect(content).not.toMatch(/\bdocument\./);
      expect(content).not.toMatch(/\bfetch\s*\(/);
    }
  });

  it("aggregates rows by tf (w, m, y) with OHLC candles, barFan, period-mean weather, monthly drawAs, and no eventOverlay outside d", () => {
    // 18-year daily USDJPY for testing yearly barFan (>= 12 samples)
    const longUsdjpy = makeWeekdayObs(
      "2008-01-02",
      "2026-12-04",
      (i) => 100 + i * 0.01 + Math.sin(i * 0.15) * 4,
    );

    const baseInput = {
      todayJst: today,
      range: "3m" as const,
      region: {
        prefCode: 23,
        prefName: "愛知県",
        city: "名古屋",
        watcherRegionKey: "tokai" as const,
        watcherRegionLabel: "東海",
      },
      weatherDays,
      usdjpy: longUsdjpy,
      us10y,
      jp10y,
      cotJpy,
      cabinetWatcher: { ok: true as const, data: watcher },
      cpiItems: { ok: true as const, data: cpi },
      mlitHousing: { ok: true as const, data: mlitBase },
    };

    const resD = buildHeroRows({ ...baseInput, tf: "d" });
    const resW = buildHeroRows({ ...baseInput, tf: "w" });
    const resM = buildHeroRows({ ...baseInput, tf: "m" });
    const resY = buildHeroRows({ ...baseInput, tf: "y" });

    // Daily: daily-series candles (open = previous close), has eventOverlay, monthly rows use monthly-points
    const usdjpyD = resD.rows.find((r) => r.id === "usdjpy")!;
    expect(usdjpyD.candles).toBeDefined();
    expect(usdjpyD.candles!.map((c) => c.date)).toEqual(
      (usdjpyD.points ?? []).map((p) => p.date),
    );
    for (let i = 1; i < usdjpyD.candles!.length; i++) {
      expect(usdjpyD.candles![i].open).toBe(usdjpyD.candles![i - 1].close);
    }
    const ratesD = resD.rows.find((r) => r.id === "rates")!;
    expect(ratesD.series?.length).toBe(2);
    for (const sub of ratesD.series ?? []) {
      expect(sub.candles, `daily rates ${sub.id}`).toBeDefined();
      expect(sub.candles!.length).toBe(sub.points.length);
    }
    // Weekly CFTC yen stays points even on 日足
    expect(resD.rows.find((r) => r.id === "cot-jpy")!.candles).toBeUndefined();
    expect(usdjpyD.eventOverlay).not.toBeNull();
    for (const mId of ["watcher", "cpi", "housing"] as const) {
      expect(resD.rows.find((r) => r.id === mId)!.drawAs).toBe(
        "monthly-points",
      );
    }

    // Weekly (3m): ~13-14 weekly candles on usdjpy and rates, 8-bar fan, no eventOverlay, monthly-points
    expect(resW.axis.range).toBe("3m");
    expect(resW.axis.futureDays).toBe(60);
    const usdjpyW = resW.rows.find((r) => r.id === "usdjpy")!;
    expect(usdjpyW.candles).toBeDefined();
    expect(usdjpyW.candles!.length).toBeGreaterThanOrEqual(12);
    expect(usdjpyW.candles!.length).toBeLessThanOrEqual(15);
    expect(usdjpyW.eventOverlay).toBeUndefined();
    expect(usdjpyW.fan).not.toBeNull();
    expect(usdjpyW.fan!.points).toHaveLength(8);
    expect(usdjpyW.today.position).toBeDefined();
    expect(usdjpyW.today.regime).toBeDefined();

    const ratesW = resW.rows.find((r) => r.id === "rates")!;
    for (const sub of ratesW.series!) {
      expect(sub.candles).toBeDefined();
      expect(sub.candles!.length).toBeGreaterThanOrEqual(12);
      expect(sub.fan).not.toBeNull();
      expect(sub.fan!.points).toHaveLength(8);
    }

    // Weather in w: aggregated period-mean line, NO candles, climatology band aggregated
    const weatherW = resW.rows.find((r) => r.id === "weather")!;
    expect(weatherW.candles).toBeUndefined();
    expect((weatherW.points ?? []).length).toBeLessThan(20);
    expect(weatherW.seasonBand?.kind).toBe("climatology");
    if (weatherW.seasonBand?.kind === "climatology") {
      expect(weatherW.seasonBand.points.length).toBeLessThan(30);
    }

    // COT-JPY in w: weekly points as-is, no candles, 8-bar fan
    const cotW = resW.rows.find((r) => r.id === "cot-jpy")!;
    expect(cotW.candles).toBeUndefined();
    expect(cotW.fan).not.toBeNull();
    expect(cotW.fan!.points).toHaveLength(8);

    // Monthly series in w: still monthly-points
    for (const mId of ["watcher", "cpi", "housing"] as const) {
      expect(resW.rows.find((r) => r.id === mId)!.drawAs).toBe(
        "monthly-points",
      );
    }

    // Monthly (3m -> auto-expanded 5y): ~60 monthly candles, 6-bar fan, monthly drawAs="monthly"
    expect(resM.axis.range).toBe("5y");
    expect(resM.axis.selectedRange).toBe("3m");
    const usdjpyM = resM.rows.find((r) => r.id === "usdjpy")!;
    expect(usdjpyM.candles!.length).toBeGreaterThanOrEqual(58);
    expect(usdjpyM.candles!.length).toBeLessThanOrEqual(62);
    expect(usdjpyM.fan).not.toBeNull();
    expect(usdjpyM.fan!.points).toHaveLength(6);
    expect(usdjpyM.eventOverlay).toBeUndefined();
    for (const mId of ["watcher", "cpi", "housing"] as const) {
      expect(resM.rows.find((r) => r.id === mId)!.drawAs).toBe("monthly");
    }

    // Yearly (3m -> auto-expanded 5y): ~6 yearly candles; 18y USDJPY has 3-bar fan, 5y US10Y is insufficient
    expect(resY.axis.range).toBe("5y");
    expect(resY.axis.selectedRange).toBe("3m");
    const usdjpyY = resY.rows.find((r) => r.id === "usdjpy")!;
    expect(usdjpyY.candles!.length).toBeGreaterThanOrEqual(5);
    expect(usdjpyY.candles!.length).toBeLessThanOrEqual(7);
    expect(usdjpyY.fan).not.toBeNull();
    expect(usdjpyY.fan!.points).toHaveLength(3);

    const ratesY = resY.rows.find((r) => r.id === "rates")!;
    for (const sub of ratesY.series!) {
      expect(sub.candles!.length).toBeGreaterThanOrEqual(5);
      expect(sub.fan).toBeNull();
      expect(sub.fanInsufficient).toBe(true);
    }

    // Monthly series in y: yearly drawAs="yearly" with 1 point per calendar year
    for (const mId of ["watcher", "cpi", "housing"] as const) {
      const mRow = resY.rows.find((r) => r.id === mId)!;
      expect(mRow.drawAs).toBe("yearly");
      const years = (mRow.points ?? []).map((p) => p.date.slice(0, 4));
      expect(new Set(years).size).toBe(years.length);
    }

    // No forbidden words across w, m, y
    for (const res of [resW, resM, resY]) {
      for (const row of res.rows) {
        for (const text of collectRowTexts(row)) {
          for (const word of FORBIDDEN_WORDS) {
            expect(text, `tf=${res.axis.tf} row=${row.id}`).not.toContain(word);
          }
        }
      }
    }
  });

  it("wires change points (max 3 in-window), optional STL trend overlay (off by default), and daily-only GARCH/quantile fan selection", () => {
    // Series with 5 clear regime shifts across 5y to verify max 3 per row and window filtering
    const shiftedUsdjpy = makeWeekdayObs(from5y, "2026-12-04", (i) => {
      if (i < 220) return 110 + Math.sin(i * 0.2) * 0.8;
      if (i < 440) return 132 + Math.sin(i * 0.2) * 0.8;
      if (i < 660) return 120 + Math.sin(i * 0.2) * 0.8;
      if (i < 880) return 148 + Math.sin(i * 0.2) * 0.8;
      if (i < 1100) return 135 + Math.sin(i * 0.2) * 0.8;
      return 158 + Math.sin(i * 0.2) * 0.8;
    });

    const baseArgs = {
      todayJst: today,
      range: "5y" as const,
      tf: "d" as const,
      usdjpy: shiftedUsdjpy,
      us10y,
      jp10y,
      cotJpy,
      weatherDays,
      cabinetWatcher: { ok: true as const, data: watcher },
      cpiItems: { ok: true as const, data: cpi },
      mlitHousing: { ok: true as const, data: mlitBase },
    };

    const resOff = buildHeroRows(baseArgs);
    const usdjpy5y = resOff.rows.find((r) => r.id === "usdjpy")!;
    expect(
      usdjpy5y.fanMethod === "quantile" || usdjpy5y.fanMethod === "garch",
    ).toBe(true);
    expect(usdjpy5y.changePoints).toBeDefined();
    expect(usdjpy5y.changePoints!.length).toBeGreaterThan(0);
    expect(usdjpy5y.changePoints!.length).toBeLessThanOrEqual(3);
    for (const cp of usdjpy5y.changePoints!) {
      expect(cp.date >= resOff.axis.from && cp.date <= resOff.axis.today).toBe(
        true,
      );
    }

    // Default stl=false: monthly rows omit stlTrend
    for (const mId of ["watcher", "cpi", "housing"] as const) {
      expect(resOff.rows.find((r) => r.id === mId)!.stlTrend).toBeUndefined();
    }

    // stl=true: monthly rows attach stlTrend
    const resOn = buildHeroRows({ ...baseArgs, stl: true });
    for (const mId of ["watcher", "cpi", "housing"] as const) {
      const trend = resOn.rows.find((r) => r.id === mId)!.stlTrend;
      expect(trend, `${mId} stlTrend`).toBeDefined();
      expect(trend!.length).toBeGreaterThanOrEqual(2);
    }

    // Weekly tf keeps barFan (no daily fanMethod / fanVolatilityWord)
    const resWeekly = buildHeroRows({ ...baseArgs, tf: "w" });
    const usdjpyW = resWeekly.rows.find((r) => r.id === "usdjpy")!;
    expect(usdjpyW.fanMethod).toBeUndefined();
    expect(usdjpyW.today.fanVolatilityWord).toBeUndefined();
  });
});
