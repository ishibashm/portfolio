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
  if (row.today.word) texts.push(row.today.word);
  if (row.today.position) texts.push(row.today.position.word);
  if (row.today.regime) {
    texts.push(
      row.today.regime.trend,
      row.today.regime.vol,
      row.today.regime.text,
    );
  }
  if (row.relation) texts.push(row.relation);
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
      "暦・方位・占星術は占い上の目安／市場・統計は投資助言ではありません／帯は過去の動きの幅で予測ではありません／相関は因果ではありません",
    );
  });

  it("orders rows from top to bottom as specified", () => {
    expect(result.rows.map((r) => r.id)).toEqual([
      "weather",
      "calendar",
      "astro",
      "usdjpy",
      "us10y",
      "jp10y",
      "cot-jpy",
      "watcher",
      "cpi",
      "housing",
      "schedule",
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

  it("builds calendar row excluding 仏滅・赤口 from bad marks and using only good/bad/neutral tones", () => {
    const cal = result.rows[1];
    expect(cal.kind).toBe("marks");
    const marks = cal.marks ?? [];
    expect(marks.length).toBeGreaterThan(0);

    // Must include future marks beyond today
    expect(marks.some((m) => m.date > today)).toBe(true);

    // Must NEVER emit 仏滅 or 赤口 as marks
    for (const m of marks) {
      expect(m.label).not.toContain("仏滅");
      expect(m.label).not.toContain("赤口");
      expect(["good", "bad", "neutral"]).toContain(m.tone);
    }

    // 吉日 uses tone "good"
    expect(
      marks.some((m) => m.tone === "good" && m.label.includes("大安")),
    ).toBe(true);
  });

  it("builds astro row with neutral marks including moon phases, setsuiri, mercury retrograde", () => {
    const astro = result.rows[2];
    expect(astro.kind).toBe("marks");
    const marks = astro.marks ?? [];
    const kinds = new Set(marks.map((m) => m.kind));
    expect(kinds.has("newMoon")).toBe(true);
    expect(kinds.has("fullMoon")).toBe(true);
    expect(kinds.has("setsuiri")).toBe(true);
    expect(kinds.has("mercuryRetro")).toBe(true);
    for (const m of marks) {
      expect(m.tone).toBe("neutral");
    }
  });

  it("builds market rows with fan bands, positionWord+regimeWords, USDJPY eventOverlay, and 5y relations", () => {
    const usdjpyRow = result.rows.find((r) => r.id === "usdjpy")!;
    const us10yRow = result.rows.find((r) => r.id === "us10y")!;
    const jp10yRow = result.rows.find((r) => r.id === "jp10y")!;
    const cotRow = result.rows.find((r) => r.id === "cot-jpy")!;

    expect(usdjpyRow.fan).not.toBeNull();
    expect(usdjpyRow.fan!.kind).toBe("pct");
    expect(usdjpyRow.eventOverlay).not.toBeNull();
    expect(usdjpyRow.eventOverlay!.ok).toBe(true);
    expect(usdjpyRow.eventOverlay!.label).toBe(EVENT_AVG_LABEL);
    expect(usdjpyRow.eventOverlay!.points.length).toBeGreaterThan(0);
    expect(usdjpyRow.today.position).toBeDefined();
    expect(usdjpyRow.today.regime).toBeDefined();

    // US10Y uses kind="diff"
    expect(us10yRow.fan).not.toBeNull();
    expect(us10yRow.fan!.kind).toBe("diff");
    expect(jp10yRow.fan).not.toBeNull();
    expect(jp10yRow.fan!.kind).toBe("diff");
    expect(cotRow.fan).not.toBeNull();
    expect(cotRow.fan!.kind).toBe("diff");

    // Strong synthetic correlation between USDJPY and US10Y -> relation attached without numbers
    expect(usdjpyRow.relation).toBe("米国10年債と一緒に動きやすい");
    expect(us10yRow.relation).toBe("ドル円と一緒に動きやすい");
    expect(usdjpyRow.relation).not.toMatch(/0\.\d|n=|%/);
  });

  it("builds schedule row with flags in axis and beyond for 確定申告 (2/16, 73 days away)", () => {
    const schedule = result.rows.find((r) => r.id === "schedule")!;
    expect(schedule.kind).toBe("flags");

    const flags = schedule.flags ?? [];
    expect(flags.some((f) => f.kind === "sq")).toBe(true);
    expect(
      flags.some((f) => f.kind === "yearEnd" && f.date === "2026-12-31"),
    ).toBe(true);
    expect(flags.some((f) => f.kind === "move")).toBe(true);

    const beyond = schedule.beyond ?? [];
    const taxFiling = beyond.find((b) => b.label.includes("確定申告"));
    expect(taxFiling).toBeDefined();
    expect(taxFiling!.date).toBe("2027-02-16");
    expect(taxFiling!.daysUntil).toBe(73);
  });

  it("uses short housing row labels that fit cleanly for both prefectures and regions", () => {
    const aichiHousing = result.rows.find((r) => r.id === "housing")!;
    expect(aichiHousing.label).toBe("マンション（愛知）");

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
    expect(tokyoResult.rows.find((r) => r.id === "housing")!.label).toBe(
      "マンション（東京）",
    );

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
    expect(shimaneResult.rows.find((r) => r.id === "housing")!.label).toBe(
      "マンション（中国地方）",
    );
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
});
