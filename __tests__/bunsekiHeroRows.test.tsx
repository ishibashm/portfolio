import fs from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  FAN_BAND_CAPTION,
  fracToPercent,
  FUTURE_ZOOM_NOTE,
  HeroTimeline,
  MIN_MARK_FRAC_GAP,
  MONTHLY_BAND_CAPTION,
  thinPointMarks,
  WEATHER_BAND_CAPTION,
} from "@/components/bunseki/HeroTimeline";
import { addDays, isWeekday } from "@/lib/bunseki/anomalyRules";
import { parseCabinetWatcherXlsx } from "@/lib/bunseki/cabinetWatcher";
import { buildCpiItemsData, parseCpiCsv } from "@/lib/bunseki/cpiItems";
import {
  buildAxis,
  buildHeroRows,
  EVENT_AVG_LABEL,
  type HeroMark,
  type HeroRow,
} from "@/lib/bunseki/hero";
import { decodeShiftJis } from "@/lib/bunseki/marketParsers";
import type { Obs } from "@/lib/bunseki/marketTypes";
import { parseMlitHousingXlsx } from "@/lib/bunseki/mlitHousing";
import type { WeatherDay } from "@/lib/bunseki/weatherHistory";

const FIXTURES_DIR = path.join(__dirname, "fixtures", "bunseki");
const ROOT = process.cwd();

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

function extractRowBlocks(html: string): Map<string, string> {
  const map = new Map<string, string>();
  const re = /<div data-hero-row="([^"]+)"/g;
  const starts: { id: string; index: number }[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) {
    starts.push({ id: m[1], index: m.index });
  }
  for (let i = 0; i < starts.length; i++) {
    const end = i + 1 < starts.length ? starts[i + 1].index : html.length;
    map.set(starts[i].id, html.slice(starts[i].index, end));
  }
  return map;
}

function buildSampleHero(range: "3m" | "1y" | "5y") {
  const today = "2026-12-05";
  const from5y = "2021-11-01";
  const fetchedAt = "2026-12-05T03:00:00.000Z";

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

  return buildHeroRows({
    todayJst: today,
    range,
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
}

describe("HeroTimeline component", () => {
  it("renders all 11 rows in mobile-first order with shared viewBox, bands, flags, position+regime words, and aligned left percentages", () => {
    const hero = buildSampleHero("3m");
    const html = renderToStaticMarkup(
      <HeroTimeline axis={hero.axis} rows={hero.rows} weatherSky="晴れ" />,
    );

    const rowIds = Array.from(
      html.matchAll(/data-hero-row="([^"]+)"/g),
      (m) => m[1],
    );
    expect(rowIds).toEqual([
      "weather",
      "koyomi",
      "usdjpy",
      "events",
      "astro",
      "us10y",
      "jp10y",
      "cot-jpy",
      "watcher",
      "cpi",
      "housing",
    ]);

    const blocks = extractRowBlocks(html);

    // Every row has exactly 1 SVG with common horizontal viewBox="0 0 1000 ..."
    for (const [id, block] of blocks.entries()) {
      const svgs = block.match(/<svg\b[^>]*>/g) ?? [];
      expect(svgs, `row ${id} should have 1 svg`).toHaveLength(1);
      expect(svgs[0]).toMatch(/viewBox="0 0 1000 \d+"/);
      expect(svgs[0]).toContain('preserveAspectRatio="none"');
    }

    // Header labels: 過去 / 今日 12/5 (fixed at 72%) / これから; 3m has no zoom note
    expect(html).toContain(">過去<");
    expect(html).toContain(">今日 12/5<");
    expect(html).toContain(">これから<");
    expect(html).toContain("left:72.00%");
    expect(html).not.toContain(FUTURE_ZOOM_NOTE);

    // Weather row: climatology band, 平年の幅 caption, solid past line, dashed forecast line, Nagoya label
    const weatherHtml = blocks.get("weather")!;
    expect(weatherHtml).toContain("名古屋の気温");
    expect(weatherHtml).toContain("晴れ 6〜14℃");
    expect(weatherHtml).toContain('data-hero-band="climatology"');
    expect(weatherHtml).toContain(WEATHER_BAND_CAPTION);
    expect(weatherHtml).toContain('data-hero-line="past"');
    expect(weatherHtml).toContain('data-hero-line="dashed"');
    expect(weatherHtml).toContain('vector-effect="non-scaling-stroke"');

    // Koyomi row: 占い上の目安 + green/red hex ONLY in koyomi row
    const koyomiHtml = blocks.get("koyomi")!;
    expect(koyomiHtml).toContain("占い上の目安");
    expect(koyomiHtml).toContain("#15803d");
    for (const [id, block] of blocks.entries()) {
      if (id === "koyomi") continue;
      expect(block, `row ${id} must not use green hex`).not.toContain(
        "#15803d",
      );
      expect(block, `row ${id} must not use red hex`).not.toContain("#b91c1c");
      expect(block, `row ${id} must not use red rgba`).not.toContain(
        "185, 28, 28",
      );
    }
    expect(html).not.toMatch(
      /emerald|rose-|red-\d|green-|theme-good|theme-bad/,
    );

    // USDJPY row: fan bands, event overlay, captions, relation, and both position + regime
    const usdjpyHtml = blocks.get("usdjpy")!;
    expect(usdjpyHtml).toContain('data-hero-band="fan-90"');
    expect(usdjpyHtml).toContain('data-hero-band="fan-50"');
    expect(usdjpyHtml).toContain('data-hero-band="event-iqr"');
    expect(usdjpyHtml).toContain('data-hero-line="event-avg"');
    expect(usdjpyHtml).toContain(FAN_BAND_CAPTION);
    expect(usdjpyHtml).toContain(EVENT_AVG_LABEL);
    expect(usdjpyHtml).toContain("米国10年債と一緒に動きやすい");
    expect(usdjpyHtml).toMatch(
      /(高い方|低い方|いつもの範囲)／(上向き|横ばい|下向き)・(荒れている|ふつう|静か)/,
    );

    // US10Y & JP10Y & COT-JPY have fan bands and position + regime
    for (const mId of ["us10y", "jp10y", "cot-jpy"]) {
      const mHtml = blocks.get(mId)!;
      expect(mHtml, `${mId} fan-90`).toContain('data-hero-band="fan-90"');
      expect(mHtml, `${mId} fan-50`).toContain('data-hero-band="fan-50"');
      expect(mHtml, `${mId} position+regime`).toMatch(
        /(高い方|低い方|いつもの範囲)／(上向き|横ばい|下向き)・(荒れている|ふつう|静か)/,
      );
    }

    // Monthly rows: seasonal band & dashed connector, no statistical % in visible text
    for (const mId of ["watcher", "cpi", "housing"]) {
      const mHtml = blocks.get(mId)!;
      expect(mHtml, `${mId} dashed connector`).toContain(
        'data-hero-line="dashed"',
      );
      const visibleText = mHtml.replace(/<[^>]+>/g, " ");
      expect(visibleText, `${mId} no YoY percent`).not.toMatch(/\d+\.\d+%/);
    }
    // cpi fixture spans >= 3 years so thin monthly-season band (opacity 0.12) and caption are drawn
    expect(blocks.get("cpi")!, "cpi seasonal band").toContain(
      'data-hero-band="monthly-season"',
    );
    expect(blocks.get("cpi")!, "cpi seasonal opacity").toContain(
      'fill-opacity="0.12"',
    );
    expect(blocks.get("cpi")!, "cpi seasonal caption").toContain(
      MONTHLY_BAND_CAPTION,
    );

    // Schedule (events) row: multi-lane short flags, concise right label, beyond 確定申告 2/16 (あと73日)
    const eventsHtml = blocks.get("events")!;
    expect(eventsHtml).toContain("→ 確定申告 2/16（あと73日）");
    expect(eventsHtml).toMatch(/次：引越し \d+\/\d+（あと\d+日）/);
    expect(eventsHtml).toContain('data-hero-lane="0"');
    expect(eventsHtml).toContain('data-hero-lane="1"');

    // Date alignment across rows: USDJPY event flag and Astro setsuiri mark on same date share exact left%
    const usdjpyRow = hero.rows.find((r) => r.id === "usdjpy")!;
    const nextEventDate = usdjpyRow.eventOverlay!.event.date;
    const expectedPct = fracToPercent(hero.axis.dateToFrac(nextEventDate));

    const usdjpyFlagMatch = new RegExp(
      `data-hero-flag="event" data-date="${nextEventDate}"[^>]*style="[^"]*left:${expectedPct}`,
    ).exec(usdjpyHtml);
    expect(usdjpyFlagMatch).not.toBeNull();

    const astroHtml = blocks.get("astro")!;
    const astroMarkMatch = new RegExp(
      `data-date="${nextEventDate}"[^>]*style="[^"]*left:${expectedPct}`,
    ).exec(astroHtml);
    expect(astroMarkMatch).not.toBeNull();
  });

  it("renders 例が少ない and omits event overlay curve when eventOverlay.ok is false", () => {
    const axis = buildAxis({ todayJst: "2026-12-05", range: "3m" });
    const row: HeroRow = {
      id: "usdjpy",
      label: "ドル円",
      kind: "line",
      points: [
        { date: "2026-10-01", value: 155.0 },
        { date: "2026-12-04", value: 159.3 },
      ],
      fan: null,
      eventOverlay: {
        event: {
          type: "setsuiri",
          date: "2026-12-07",
          label: "節入り（大雪）",
          daysUntil: 2,
        },
        label: EVENT_AVG_LABEL,
        ok: false,
        n: 8,
        reason: "例が少ない",
        points: [],
      },
      today: { valueText: "159.30円" },
    };

    const html = renderToStaticMarkup(
      <HeroTimeline axis={axis} rows={[row]} />,
    );
    expect(html).toContain("例が少ない");
    expect(html).not.toContain('data-hero-band="event-iqr"');
    expect(html).not.toContain('data-hero-line="event-avg"');
    expect(html).toContain('data-hero-flag="event"');
  });

  it("keeps failed rows visible with 取得できませんでした", () => {
    const axis = buildAxis({ todayJst: "2026-12-05", range: "3m" });
    const failedRow: HeroRow = {
      id: "us10y",
      label: "米国10年債",
      kind: "line",
      points: [],
      fan: null,
      today: { valueText: "取得できませんでした" },
    };
    const html = renderToStaticMarkup(
      <HeroTimeline axis={axis} rows={[failedRow]} />,
    );
    expect(html).toContain('data-hero-row="us10y"');
    expect(html).toContain("取得できませんでした");
  });

  it("thins dense calendar marks in 5y view with >=6px spacing, drops 大安-only marks, shows future zoom note, and renders icon-only eclipses", () => {
    const axis5y = buildAxis({ todayJst: "2026-12-05", range: "5y" });
    const marks: HeroMark[] = [
      { date: "2026-10-01", label: "大安", kind: "lucky", tone: "good" },
      { date: "2026-10-02", label: "一粒万倍日", kind: "lucky", tone: "good" },
      { date: "2026-10-03", label: "天赦日", kind: "lucky", tone: "good" },
      { date: "2026-10-04", label: "凶日", kind: "bad", tone: "bad" },
      { date: "2026-11-20", label: "大安", kind: "lucky", tone: "good" },
    ];
    const kept = thinPointMarks("calendar", marks, axis5y.dateToFrac);
    expect(kept.some((m) => m.label === "天赦日")).toBe(true);
    expect(kept.length).toBeLessThan(marks.length);
    for (let i = 1; i < kept.length; i++) {
      const gap =
        axis5y.dateToFrac(kept[i].date) - axis5y.dateToFrac(kept[i - 1].date);
      expect(gap).toBeGreaterThanOrEqual(MIN_MARK_FRAC_GAP - 1e-9);
    }

    // 5y full render: future zoom note shown, no 大安-only marks, eclipse rendered without text pill
    const hero5y = buildSampleHero("5y");
    const html5y = renderToStaticMarkup(
      <HeroTimeline axis={hero5y.axis} rows={hero5y.rows} weatherSky="晴れ" />,
    );
    expect(html5y).toContain(FUTURE_ZOOM_NOTE);
    expect(html5y).toContain("left:72.00%");
    const blocks5y = extractRowBlocks(html5y);
    const koyomi5y = blocks5y.get("koyomi")!;
    expect(koyomi5y).not.toMatch(/title="\d+\/\d+ 大安"/);

    const astro5y = blocks5y.get("astro")!;
    const eclipseSpans = Array.from(
      astro5y.matchAll(
        /<span[^>]*data-hero-mark="eclipse"[^>]*>([^<]*)<\/span>/g,
      ),
    );
    expect(eclipseSpans.length).toBeGreaterThan(0);
    for (const m of eclipseSpans) {
      expect(m[1]).toBe("");
    }
  });

  it("does not contain 'use client' directive", () => {
    const src = fs.readFileSync(
      path.join(ROOT, "src/components/bunseki/HeroTimeline.tsx"),
      "utf8",
    );
    expect(src).not.toContain("use client");
  });
});
