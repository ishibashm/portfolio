import fs from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  buildFanPolygons,
  CANDLE_CLOSE_CAPTION,
  CHANGEPOINT_LEGEND_CAPTION,
  FAN_BAND_CAPTION,
  fracToPercent,
  FUTURE_ZOOM_NOTE,
  HeroTimeline,
  INDICATOR_LEGEND_CAPTION,
  KOYOMI_EVENTS_HEIGHT,
  layoutScheduleFlags,
  LINE_SVG_HEIGHT,
  MAX_FLAG_LANES,
  MIN_MARK_FRAC_GAP,
  MONTHLY_BAND_CAPTION,
  SCHEDULE_FLAG_GAP_PX,
  SCHEDULE_REF_WIDTH_PX,
  shouldDrawCandles,
  SPARK_SVG_HEIGHT,
  thinPointMarks,
  WEATHER_BAND_CAPTION,
} from "@/components/bunseki/HeroTimeline";
import { addDays, isWeekday } from "@/lib/bunseki/anomalyRules";
import { parseCabinetWatcherXlsx } from "@/lib/bunseki/cabinetWatcher";
import type { Tf } from "@/lib/bunseki/chart";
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
  const legendStart = html.indexOf('data-hero-legend="true"');
  const limit = legendStart >= 0 ? legendStart : html.length;
  for (let i = 0; i < starts.length; i++) {
    const end = i + 1 < starts.length ? starts[i + 1].index : limit;
    map.set(starts[i].id, html.slice(starts[i].index, end));
  }
  return map;
}

function buildSampleHero(range: "3m" | "1y" | "5y", tf: Tf = "d") {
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
    tf,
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
  it("renders all 8 consolidated rows in display order with shared viewBox, dual-line rates, 2-lane koyomi-events, sparklines, and a single unified legend", () => {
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
      "usdjpy",
      "koyomi-events",
      "rates",
      "cot-jpy",
      "watcher",
      "cpi",
      "housing",
    ]);

    // Old split row IDs must not remain
    for (const legacyId of ["koyomi", "events", "astro", "us10y", "jp10y"]) {
      expect(html).not.toContain(`data-hero-row="${legacyId}"`);
    }

    const blocks = extractRowBlocks(html);

    // Every row has exactly 1 SVG with common horizontal viewBox="0 0 1000 ..."
    for (const [id, block] of blocks.entries()) {
      const svgs = block.match(/<svg\b[^>]*>/g) ?? [];
      expect(svgs, `row ${id} should have 1 svg`).toHaveLength(1);
      expect(svgs[0]).toMatch(/viewBox="0 0 1000 \d+"/);
      expect(svgs[0]).toContain('preserveAspectRatio="none"');
    }

    // Compact row SVG heights: line rows (36-40px), koyomi-events (36-44px), sparklines (18-22px)
    expect(blocks.get("weather")).toContain(
      `viewBox="0 0 1000 ${LINE_SVG_HEIGHT}"`,
    );
    expect(blocks.get("usdjpy")).toContain(
      `viewBox="0 0 1000 ${LINE_SVG_HEIGHT}"`,
    );
    expect(blocks.get("rates")).toContain(
      `viewBox="0 0 1000 ${LINE_SVG_HEIGHT}"`,
    );
    expect(blocks.get("cot-jpy")).toContain(
      `viewBox="0 0 1000 ${LINE_SVG_HEIGHT}"`,
    );
    expect(blocks.get("koyomi-events")).toContain(
      `viewBox="0 0 1000 ${KOYOMI_EVENTS_HEIGHT}"`,
    );
    for (const sparkId of ["watcher", "cpi", "housing"]) {
      expect(blocks.get(sparkId)).toContain(
        `viewBox="0 0 1000 ${SPARK_SVG_HEIGHT}"`,
      );
    }

    // Header labels: 過去 / 今日 12/5 (fixed at 72%) / これから; 3m has no zoom note
    expect(html).toContain(">過去<");
    expect(html).toContain(">今日 12/5<");
    expect(html).toContain(">これから<");
    expect(html).toContain("left:72.00%");
    expect(html).not.toContain(FUTURE_ZOOM_NOTE);

    // Single unified legend outside rows (captions must NOT be repeated inside rows)
    expect(html.match(/data-hero-legend="true"/g) ?? []).toHaveLength(1);
    expect(html.split(FAN_BAND_CAPTION).length - 1).toBe(1);
    expect(html.split(EVENT_AVG_LABEL).length - 1).toBe(1);
    expect(html.split(WEATHER_BAND_CAPTION).length - 1).toBe(1);
    expect(html.split(MONTHLY_BAND_CAPTION).length - 1).toBe(1);
    expect(html.split(INDICATOR_LEGEND_CAPTION).length - 1).toBe(1);
    expect(html).toMatch(/data-hero-legend-swatch="fan"[^>]*--hero-fan-fill/);
    for (const [id, block] of blocks.entries()) {
      expect(block, `row ${id} should not repeat fan caption`).not.toContain(
        FAN_BAND_CAPTION,
      );
      expect(block, `row ${id} should not repeat event caption`).not.toContain(
        EVENT_AVG_LABEL,
      );
      expect(
        block,
        `row ${id} should not repeat weather caption`,
      ).not.toContain(WEATHER_BAND_CAPTION);
      expect(
        block,
        `row ${id} should not repeat monthly caption`,
      ).not.toContain(MONTHLY_BAND_CAPTION);
    }

    // Weather row: climatology band, solid past line, dashed forecast line, Nagoya label
    const weatherHtml = blocks.get("weather")!;
    expect(weatherHtml).toContain("名古屋の気温");
    expect(weatherHtml).toContain("晴れ 6〜14℃");
    expect(weatherHtml).toContain('data-hero-band="climatology"');
    expect(weatherHtml).toContain('data-hero-line="past"');
    expect(weatherHtml).toContain('data-hero-line="dashed"');
    expect(weatherHtml).toContain('vector-effect="non-scaling-stroke"');

    // Koyomi-events row: no repeated 占い上の目安, green/red hex ONLY in koyomi-events, combined marks + 2-lane flags + beyond
    const koyomiEventsHtml = blocks.get("koyomi-events")!;
    expect(koyomiEventsHtml).toContain("暦と予定");
    expect(koyomiEventsHtml).not.toContain("占い上の目安");
    expect(koyomiEventsHtml).toContain("#15803d");
    expect(koyomiEventsHtml).toContain('data-hero-mark="lucky"');
    expect(koyomiEventsHtml).toContain('data-hero-mark="setsuiri"');
    expect(koyomiEventsHtml).toContain('data-hero-mark="newMoon"');
    expect(koyomiEventsHtml).toContain('data-hero-mark="fullMoon"');
    expect(koyomiEventsHtml).toContain("→ 確定申告 2/16（あと73日）");
    expect(koyomiEventsHtml).toContain("次は12/7 大雪");
    expect(koyomiEventsHtml).toMatch(/次：引越し \d+\/\d+（あと\d+日）/);

    const laneAttrs = Array.from(
      koyomiEventsHtml.matchAll(/data-hero-lane="(\d+)"/g),
      (m) => Number(m[1]),
    );
    expect(laneAttrs.length).toBeGreaterThan(0);
    for (const lane of laneAttrs) {
      expect(lane).toBeLessThan(MAX_FLAG_LANES);
    }

    for (const [id, block] of blocks.entries()) {
      if (id === "koyomi-events") continue;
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

    // USDJPY row: navy fan bands, event overlay, relation, and position + regime
    const usdjpyHtml = blocks.get("usdjpy")!;
    expect(usdjpyHtml).toContain('data-hero-band="fan-90"');
    expect(usdjpyHtml).toContain('data-hero-band="fan-50"');
    expect(usdjpyHtml).toContain('data-hero-band="fan-50-edge"');
    expect(usdjpyHtml).toMatch(
      /data-hero-band="fan-90"[^>]*fill="var\(--hero-fan-fill, #1e3a6e\)"[^>]*fill-opacity="0\.25"/,
    );
    expect(usdjpyHtml).toMatch(
      /data-hero-band="fan-50"[^>]*fill="var\(--hero-fan-fill, #1e3a6e\)"[^>]*fill-opacity="0\.45"/,
    );
    expect(usdjpyHtml).toContain('data-hero-band="event-iqr"');
    expect(usdjpyHtml).toContain('data-hero-line="event-avg"');
    expect(usdjpyHtml).toContain("米国10年債と一緒に動きやすい");
    expect(usdjpyHtml).toMatch(
      /(高い方|低い方|いつもの範囲)／(上向き|横ばい|下向き)・(荒れている|ふつう|静か)/,
    );

    // Rates row: dual daily candles (us10y + jp10y), dual fans, 2 right-end summaries, and relation
    const ratesHtml = blocks.get("rates")!;
    expect(ratesHtml).toContain("金利");
    expect(ratesHtml).toContain(
      'data-hero-candles="true" data-hero-series="us10y"',
    );
    expect(ratesHtml).toContain(
      'data-hero-candles="true" data-hero-series="jp10y"',
    );
    expect(ratesHtml).toContain(
      'data-hero-band="fan-90" data-hero-series="us10y"',
    );
    expect(ratesHtml).toContain(
      'data-hero-band="fan-90" data-hero-series="jp10y"',
    );
    expect(ratesHtml).toContain(
      'data-hero-band="fan-50" data-hero-series="us10y"',
    );
    expect(ratesHtml).toContain(
      'data-hero-band="fan-50" data-hero-series="jp10y"',
    );
    expect(ratesHtml).toContain('data-hero-rate-summary="us10y"');
    expect(ratesHtml).toContain('data-hero-rate-summary="jp10y"');
    expect(ratesHtml).toMatch(/米 \d+\.\d+%/);
    expect(ratesHtml).toMatch(/日 \d+\.\d+%/);
    expect(ratesHtml).toMatch(
      /(高い方|低い方|いつもの範囲)／(上向き|横ばい|下向き)/,
    );
    expect(ratesHtml).toContain("ドル円と一緒に動きやすい");

    // COT-JPY has fan bands and position + regime
    const cotHtml = blocks.get("cot-jpy")!;
    expect(cotHtml).toContain('data-hero-band="fan-90"');
    expect(cotHtml).toContain('data-hero-band="fan-50"');
    expect(cotHtml).toMatch(
      /(高い方|低い方|いつもの範囲)／(上向き|横ばい|下向き)・(荒れている|ふつう|静か)/,
    );

    // Monthly sparkline rows: short labels + subLabels, dashed connector, no statistical % in visible text
    expect(blocks.get("watcher")!).toContain("景況感");
    expect(blocks.get("watcher")!).toContain("東海");
    expect(blocks.get("cpi")!).toContain("物価");
    expect(blocks.get("cpi")!).toContain("自動車CPI");
    expect(blocks.get("housing")!).toContain("マンション");
    expect(blocks.get("housing")!).toContain("愛知");

    for (const mId of ["watcher", "cpi", "housing"]) {
      const mHtml = blocks.get(mId)!;
      expect(mHtml, `${mId} dashed connector`).toContain(
        'data-hero-line="dashed"',
      );
      const visibleText = mHtml.replace(/<[^>]+>/g, " ");
      expect(visibleText, `${mId} no YoY percent`).not.toMatch(/\d+\.\d+%/);
    }
    expect(blocks.get("cpi")!, "cpi seasonal band").toContain(
      'data-hero-band="monthly-season"',
    );
    expect(blocks.get("cpi")!, "cpi seasonal opacity").toContain(
      'fill-opacity="0.12"',
    );

    // Date alignment across rows: USDJPY event flag and koyomi-events setsuiri mark on same date share exact left%
    const usdjpyRow = hero.rows.find((r) => r.id === "usdjpy")!;
    const nextEventDate = usdjpyRow.eventOverlay!.event.date;
    const expectedPct = fracToPercent(hero.axis.dateToFrac(nextEventDate));

    const usdjpyFlagMatch = new RegExp(
      `data-hero-flag="event" data-date="${nextEventDate}"[^>]*style="[^"]*left:${expectedPct}`,
    ).exec(usdjpyHtml);
    expect(usdjpyFlagMatch).not.toBeNull();

    const setsuiriMarkMatch = new RegExp(
      `data-hero-mark="setsuiri" data-date="${nextEventDate}"[^>]*style="[^"]*left:${expectedPct}`,
    ).exec(koyomiEventsHtml);
    expect(setsuiriMarkMatch).not.toBeNull();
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

  it("keeps failed rows visible with 取得できませんでした (including combined rates row)", () => {
    const axis = buildAxis({ todayJst: "2026-12-05", range: "3m" });
    const failedRatesRow: HeroRow = {
      id: "rates",
      label: "金利",
      kind: "rates",
      series: [
        {
          id: "us10y",
          shortLabel: "米",
          label: "米国10年債",
          points: [],
          fan: null,
          today: { valueText: "取得できませんでした" },
        },
        {
          id: "jp10y",
          shortLabel: "日",
          label: "日本10年債",
          points: [],
          fan: null,
          today: { valueText: "取得できませんでした" },
        },
      ],
      today: { valueText: "取得できませんでした" },
    };
    const html = renderToStaticMarkup(
      <HeroTimeline axis={axis} rows={[failedRatesRow]} />,
    );
    expect(html).toContain('data-hero-row="rates"');
    expect(html).toContain("米 取得できませんでした");
    expect(html).toContain("日 取得できませんでした");
  });

  it("thins dense calendar marks in 5y view with >=6px spacing, drops 大安-only marks, shows future zoom note in legend, and renders icon-only eclipses", () => {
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

    // 5y full render: future zoom note shown once, no 大安-only marks, eclipse rendered without text pill
    const hero5y = buildSampleHero("5y");
    const html5y = renderToStaticMarkup(
      <HeroTimeline axis={hero5y.axis} rows={hero5y.rows} weatherSky="晴れ" />,
    );
    expect(html5y).toContain(FUTURE_ZOOM_NOTE);
    expect(html5y).toContain("left:72.00%");
    const blocks5y = extractRowBlocks(html5y);
    const koyomiEvents5y = blocks5y.get("koyomi-events")!;
    expect(koyomiEvents5y).not.toMatch(/title="\d+\/\d+ 大安"/);

    const eclipseSpans = Array.from(
      koyomiEvents5y.matchAll(
        /<span[^>]*data-hero-mark="eclipse"[^>]*>([^<]*)<\/span>/g,
      ),
    );
    expect(eclipseSpans.length).toBeGreaterThan(0);
    for (const m of eclipseSpans) {
      expect(m[1]).toBe("");
    }
  });

  it("clamps oversized 90% fan to <=70% of row height while preserving past-line vertical readability", () => {
    const axis = buildAxis({ todayJst: "2026-12-05", range: "3m" });
    const row: HeroRow = {
      id: "usdjpy",
      label: "ドル円",
      kind: "line",
      points: [
        { date: "2026-09-10", value: 155 },
        { date: "2026-10-15", value: 157 },
        { date: "2026-12-04", value: 159 },
      ],
      fan: {
        kind: "pct",
        anchorDate: "2026-12-04",
        anchorValue: 159,
        gapDays: 1,
        n: 500,
        points: [
          {
            date: "2026-12-10",
            horizonDays: 5,
            p05: 145,
            p25: 153,
            p50: 159,
            p75: 165,
            p95: 173,
          },
          {
            date: "2027-01-19",
            horizonDays: 45,
            p05: 125,
            p25: 145,
            p50: 159,
            p75: 173,
            p95: 195,
          },
        ],
      },
      today: { valueText: "159.00円" },
    };

    const html = renderToStaticMarkup(
      <HeroTimeline axis={axis} rows={[row]} />,
    );
    const fan90Match = /data-hero-band="fan-90" points="([^"]+)"/.exec(html);
    expect(fan90Match).not.toBeNull();
    const ys = fan90Match![1]
      .split(/\s+/)
      .map((pair) => Number(pair.split(",")[1]));
    const fanHeight = Math.max(...ys) - Math.min(...ys);
    expect(fanHeight).toBeLessThanOrEqual(LINE_SVG_HEIGHT * 0.7 + 0.5);
    expect(fanHeight).toBeGreaterThan(LINE_SVG_HEIGHT * 0.25);

    // Past line must not be squashed flat
    const pastMatch = /data-hero-line="past" points="([^"]+)"/.exec(html);
    expect(pastMatch).not.toBeNull();
    const pastYs = pastMatch![1]
      .split(/\s+/)
      .map((pair) => Number(pair.split(",")[1]));
    const pastHeight = Math.max(...pastYs) - Math.min(...pastYs);
    expect(pastHeight).toBeGreaterThan(LINE_SVG_HEIGHT * 0.25);

    // Direct buildFanPolygons check on flat valueToY
    const shapes = buildFanPolygons(
      row.fan!,
      axis,
      (v) => 26 - (v - 159) * 3,
      LINE_SVG_HEIGHT,
    );
    expect(shapes).not.toBeNull();
    const directYs = shapes!.outer90
      .split(/\s+/)
      .map((pair) => Number(pair.split(",")[1]));
    expect(Math.max(...directYs) - Math.min(...directYs)).toBeLessThanOrEqual(
      LINE_SVG_HEIGHT * 0.7 + 0.5,
    );
  });

  it("lays out koyomi-events flags in at most 2 lanes without any same-lane rectangle overlap at 375px and 1280px widths", () => {
    for (const range of ["3m", "1y", "5y"] as const) {
      const hero = buildSampleHero(range);
      const combined = hero.rows.find((r) => r.id === "koyomi-events")!;
      const { placed, laneCount } = layoutScheduleFlags(
        combined.flags ?? [],
        hero.axis.dateToFrac,
        SCHEDULE_REF_WIDTH_PX,
      );
      expect(placed.length).toBeGreaterThan(0);
      expect(laneCount).toBeLessThanOrEqual(MAX_FLAG_LANES);
      for (const p of placed) {
        expect(p.lane).toBeLessThan(MAX_FLAG_LANES);
      }

      // Verify zero overlap per lane at both narrow (375 viewport ~295px) and wide (1280 viewport ~600px) widths
      for (const widthPx of [SCHEDULE_REF_WIDTH_PX, 306, 600]) {
        const byLane = new Map<number, { left: number; right: number }[]>();
        for (const p of placed) {
          const w = p.rightPx - p.leftPx;
          const x = p.frac * widthPx;
          const left =
            p.transform === "translateX(-100%)"
              ? x - w
              : p.transform === "translateX(0%)"
                ? x
                : x - w / 2;
          const right = left + w;
          expect(
            left,
            `range=${range} width=${widthPx} ${p.label}`,
          ).toBeGreaterThanOrEqual(-1);
          expect(
            right,
            `range=${range} width=${widthPx} ${p.label}`,
          ).toBeLessThanOrEqual(widthPx + 1);
          const list = byLane.get(p.lane) ?? [];
          list.push({ left, right });
          byLane.set(p.lane, list);
        }
        for (const [lane, rects] of byLane.entries()) {
          rects.sort((a, b) => a.left - b.left);
          for (let i = 1; i < rects.length; i++) {
            expect(
              rects[i].left - rects[i - 1].right,
              `range=${range} width=${widthPx} lane=${lane} overlap`,
            ).toBeGreaterThanOrEqual(SCHEDULE_FLAG_GAP_PX - 0.1);
          }
        }
      }
    }
  });

  it("does not contain 'use client' directive", () => {
    const src = fs.readFileSync(
      path.join(ROOT, "src/components/bunseki/HeroTimeline.tsx"),
      "utf8",
    );
    expect(src).not.toContain("use client");
  });

  it("renders candlesticks for w/m/y on daily series, falls back to line when bars are too dense, and shows close-candle legend once", () => {
    expect(shouldDrawCandles(14)).toBe(true);
    expect(shouldDrawCandles(60)).toBe(true);
    expect(shouldDrawCandles(260)).toBe(false);

    // Weekly + 3m: candles on usdjpy & rates, no candles on weather/cot/monthly, caption once, no event-avg
    const heroW = buildSampleHero("3m", "w");
    const htmlW = renderToStaticMarkup(
      <HeroTimeline axis={heroW.axis} rows={heroW.rows} weatherSky="晴れ" />,
    );
    const blocksW = extractRowBlocks(htmlW);

    expect(blocksW.get("usdjpy")).toContain('data-hero-candles="true"');
    expect(blocksW.get("usdjpy")).toContain('data-hero-candle="up"');
    expect(blocksW.get("usdjpy")).toContain('data-hero-candle="down"');
    expect(blocksW.get("usdjpy")).toContain('fill="none"');
    expect(blocksW.get("usdjpy")).toContain(
      'vector-effect="non-scaling-stroke"',
    );
    expect(blocksW.get("usdjpy")).not.toContain('data-hero-line="event-avg"');
    const usdjpyWCount = /data-candle-count="(\d+)"/.exec(
      blocksW.get("usdjpy")!,
    );
    expect(usdjpyWCount).not.toBeNull();
    expect(Number(usdjpyWCount![1])).toBeGreaterThanOrEqual(12);
    expect(Number(usdjpyWCount![1])).toBeLessThanOrEqual(15);

    expect(blocksW.get("rates")).toContain(
      'data-hero-candles="true" data-hero-series="us10y"',
    );
    expect(blocksW.get("rates")).toContain(
      'data-hero-candles="true" data-hero-series="jp10y"',
    );
    expect(blocksW.get("weather")).not.toContain('data-hero-candles="true"');
    expect(blocksW.get("cot-jpy")).not.toContain('data-hero-candles="true"');
    expect(blocksW.get("watcher")).toContain(
      'data-hero-draw-as="monthly-points"',
    );
    expect(htmlW.split("終値から作成").length - 1).toBe(1);
    expect(htmlW).toContain(CANDLE_CLOSE_CAPTION);

    // No green/red outside koyomi-events
    for (const [id, block] of blocksW.entries()) {
      if (id === "koyomi-events") continue;
      expect(block, `w row ${id}`).not.toContain("#15803d");
      expect(block, `w row ${id}`).not.toContain("#b91c1c");
    }

    // Weekly + 5y (~260 bars -> < 2px/bar): falls back to close polyline without candle legend
    const heroW5y = buildSampleHero("5y", "w");
    const htmlW5y = renderToStaticMarkup(
      <HeroTimeline
        axis={heroW5y.axis}
        rows={heroW5y.rows}
        weatherSky="晴れ"
      />,
    );
    expect(htmlW5y).not.toContain('data-hero-candles="true"');
    expect(htmlW5y).not.toContain("終値から作成");
    expect(extractRowBlocks(htmlW5y).get("usdjpy")).toContain(
      'data-hero-line="past"',
    );

    // Monthly + 3m (auto-expanded to 5y): range note, ~60 candles, monthly drawAs="monthly"
    const heroM = buildSampleHero("3m", "m");
    const htmlM = renderToStaticMarkup(
      <HeroTimeline axis={heroM.axis} rows={heroM.rows} weatherSky="晴れ" />,
    );
    const blocksM = extractRowBlocks(htmlM);
    expect(htmlM).toContain('data-hero-range-note="true"');
    expect(htmlM).toContain("月足は5年表示");
    expect(blocksM.get("usdjpy")).toContain('data-hero-candles="true"');
    expect(blocksM.get("usdjpy")).toContain('data-hero-band="bollinger"');
    expect(blocksM.get("usdjpy")).toContain('data-hero-line="ma-short"');
    expect(blocksM.get("usdjpy")).toContain('data-hero-line="ma-long"');
    const usdjpyMCount = /data-candle-count="(\d+)"/.exec(
      blocksM.get("usdjpy")!,
    );
    expect(Number(usdjpyMCount![1])).toBeGreaterThanOrEqual(58);
    expect(blocksM.get("watcher")).toContain('data-hero-draw-as="monthly"');
    // Watcher gets BB/MA overlays in m/y timeframe while keeping compact SPARK_SVG_HEIGHT
    expect(blocksM.get("watcher")).toContain(
      `viewBox="0 0 1000 ${SPARK_SVG_HEIGHT}"`,
    );
    expect(blocksM.get("watcher")).toContain('data-hero-band="bollinger"');
    expect(blocksM.get("watcher")).toContain('data-hero-line="ma-short"');
    expect(blocksM.get("watcher")).toContain('data-hero-line="ma-long"');
    // CPI and housing never get BB/MA/level overlays
    for (const noOverlayId of ["cpi", "housing"] as const) {
      expect(blocksM.get(noOverlayId)).not.toContain(
        'data-hero-band="bollinger"',
      );
      expect(blocksM.get(noOverlayId)).not.toContain(
        'data-hero-line="ma-short"',
      );
      expect(blocksM.get(noOverlayId)).not.toContain('data-hero-level="true"');
    }
    expect(htmlM.split("終値から作成").length - 1).toBe(1);

    // Yearly + 3m (auto-expanded to 5y): range note, ~6 candles, yearly drawAs="yearly", insufficient fan label
    const heroY = buildSampleHero("3m", "y");
    const htmlY = renderToStaticMarkup(
      <HeroTimeline axis={heroY.axis} rows={heroY.rows} weatherSky="晴れ" />,
    );
    const blocksY = extractRowBlocks(htmlY);
    expect(htmlY).toContain("年足は5年表示");
    expect(blocksY.get("usdjpy")).toContain('data-hero-candles="true"');
    const usdjpyYCount = /data-candle-count="(\d+)"/.exec(
      blocksY.get("usdjpy")!,
    );
    expect(Number(usdjpyYCount![1])).toBeGreaterThanOrEqual(5);
    expect(Number(usdjpyYCount![1])).toBeLessThanOrEqual(7);
    expect(blocksY.get("usdjpy")).toContain(
      'data-hero-fan-insufficient="true"',
    );
    expect(blocksY.get("usdjpy")).toContain("例が少ない");
    expect(blocksY.get("watcher")).toContain('data-hero-draw-as="yearly"');
    expect(htmlY.split("終値から作成").length - 1).toBe(1);
  });

  it("renders at most 3 in-window change point ticks per row, omits out-of-window ones, draws STL trend overlay in solid navy, and caps right-hand words to <= 3", () => {
    const axis = buildAxis({ todayJst: "2026-12-05", range: "3m" });
    const usdjpyWithCps: HeroRow = {
      id: "usdjpy",
      label: "ドル円",
      kind: "line",
      points: [
        { date: "2026-09-10", value: 150 },
        { date: "2026-10-10", value: 154 },
        { date: "2026-12-04", value: 158 },
      ],
      changePoints: [
        // Out of 3m window -> MUST NOT render
        {
          date: "2025-05-01",
          direction: "上",
          meanBefore: 140,
          meanAfter: 150,
        },
        // 4 in-window -> MUST cap at 3
        {
          date: "2026-09-20",
          direction: "上",
          meanBefore: 148,
          meanAfter: 152,
        },
        {
          date: "2026-10-15",
          direction: "下",
          meanBefore: 152,
          meanAfter: 149,
        },
        {
          date: "2026-11-05",
          direction: "上",
          meanBefore: 149,
          meanAfter: 155,
        },
        {
          date: "2026-11-25",
          direction: "上",
          meanBefore: 155,
          meanAfter: 159,
        },
      ],
      today: {
        valueText: "158.00円",
        position: { percentile: 85, word: "高い方" },
        regime: {
          trend: "上向き",
          vol: "ふつう",
          text: "上向き・ふつう",
          slope: 0.5,
          volRatio: 1,
        },
        fanVolatilityWord: "いまは普段より揺れが大きい",
      },
    };
    const usdjpyWith3ExistingWords: HeroRow = {
      ...usdjpyWithCps,
      id: "cot-jpy",
      label: "CFTC投機筋の円",
      today: {
        ...usdjpyWithCps.today,
        indicatorShortWord: "帯の上の外",
      },
    };
    const cpiWithStl: HeroRow = {
      id: "cpi",
      label: "物価",
      subLabel: "自動車CPI",
      kind: "monthly",
      points: [
        { date: "2026-09-01", value: 105 },
        { date: "2026-10-01", value: 106 },
        { date: "2026-11-01", value: 107 },
      ],
      stlTrend: [
        { date: "2026-09-01", value: 105.2 },
        { date: "2026-10-01", value: 105.8 },
        { date: "2026-11-01", value: 106.4 },
      ],
      today: { valueText: "107.0" },
    };

    const html = renderToStaticMarkup(
      <HeroTimeline
        axis={axis}
        rows={[usdjpyWithCps, usdjpyWith3ExistingWords, cpiWithStl]}
        stlEnabled={true}
        stlToggleHref="/bunseki?range=3m&s=usdjpy"
      />,
    );
    const blocks = extractRowBlocks(html);

    // Out-of-window change point omitted; capped at 3 ticks
    const usdjpyBlock = blocks.get("usdjpy")!;
    const cpDates = Array.from(
      usdjpyBlock.matchAll(/data-hero-changepoint="true" data-date="([^"]+)"/g),
      (m) => m[1],
    );
    expect(cpDates).toHaveLength(3);
    expect(cpDates).not.toContain("2025-05-01");
    expect(html.split(CHANGEPOINT_LEGEND_CAPTION).length - 1).toBe(1);

    // 2 existing words -> appends fanVolatilityWord (total 3)
    expect(usdjpyBlock).toContain('data-hero-fan-vol="true"');
    expect(usdjpyBlock).toContain("いまは普段より揺れが大きい");

    // 3 existing words (position + regime + indicatorShortWord) -> suppresses fanVolatilityWord on row
    const cotBlock = blocks.get("cot-jpy")!;
    expect(cotBlock).toContain('data-hero-indicator-word="true"');
    expect(cotBlock).not.toContain('data-hero-fan-vol="true"');

    // STL trend line drawn in solid navy (no dasharray)
    const cpiBlock = blocks.get("cpi")!;
    expect(cpiBlock).toContain('data-hero-line="stl-trend"');
    expect(cpiBlock).toMatch(/data-hero-line="stl-trend"[^>]*stroke="#1e3a6e"/);
    expect(cpiBlock).not.toMatch(
      /data-hero-line="stl-trend"[^>]*stroke-dasharray/,
    );
    expect(html).toContain("傾向線 切");
  });

  it("renders BB band (0.10-0.14 opacity), subtle MA lines (width 1, opacity 0.7), key level lines, and at most 1 shortWord per row/sub-series", () => {
    const hero3m = buildSampleHero("3m", "d");
    const html3m = renderToStaticMarkup(
      <HeroTimeline axis={hero3m.axis} rows={hero3m.rows} weatherSky="晴れ" />,
    );
    const blocks3m = extractRowBlocks(html3m);

    // Overlay rows in daily mode: weather, usdjpy, rates (us10y + jp10y), cot-jpy
    for (const id of ["weather", "usdjpy", "cot-jpy"] as const) {
      const block = blocks3m.get(id)!;
      expect(block, `${id} BB band`).toContain('data-hero-band="bollinger"');
      expect(block, `${id} BB opacity`).toMatch(
        /data-hero-band="bollinger"[^>]*fill-opacity="0\.1[0-4]"/,
      );
      expect(block, `${id} ma-short`).toContain('data-hero-line="ma-short"');
      expect(block, `${id} ma-long`).toContain('data-hero-line="ma-long"');
      expect(block, `${id} ma opacity & width`).toMatch(
        /data-hero-line="ma-short"[^>]*stroke-opacity="0\.7"[^>]*stroke-width="1"/,
      );
      const shortWords = block.match(/data-hero-indicator-word="true"/g) ?? [];
      expect(shortWords.length, `${id} <= 1 shortWord`).toBeLessThanOrEqual(1);
    }

    // Key level dashed lines rendered on series with in-range levels (no numeric level labels on right end)
    expect(blocks3m.get("usdjpy")).toContain('data-hero-level="true"');

    // Rates sub-series overlays & <= 1 shortWord per sub-series
    const ratesBlock = blocks3m.get("rates")!;
    for (const subId of ["us10y", "jp10y"] as const) {
      expect(ratesBlock).toContain(
        `data-hero-band="bollinger" data-hero-series="${subId}"`,
      );
      expect(ratesBlock).toContain(
        `data-hero-line="ma-short" data-hero-series="${subId}"`,
      );
      expect(ratesBlock).toContain(
        `data-hero-line="ma-long" data-hero-series="${subId}"`,
      );
      const subShortWords =
        ratesBlock.match(
          new RegExp(
            `data-hero-indicator-word="true" data-hero-series="${subId}"`,
            "g",
          ),
        ) ?? [];
      expect(subShortWords.length).toBeLessThanOrEqual(1);
    }

    // Watcher in d/w has no SVG overlays; cpi & housing never have SVG overlays
    for (const id of ["watcher", "cpi", "housing"] as const) {
      const block = blocks3m.get(id)!;
      expect(block, `${id} no BB in d`).not.toContain(
        'data-hero-band="bollinger"',
      );
      expect(block, `${id} no ma-short in d`).not.toContain(
        'data-hero-line="ma-short"',
      );
      expect(block, `${id} no level in d`).not.toContain(
        'data-hero-level="true"',
      );
      const shortWords = block.match(/data-hero-indicator-word="true"/g) ?? [];
      expect(shortWords.length, `${id} <= 1 shortWord`).toBeLessThanOrEqual(1);
    }
  });
});
