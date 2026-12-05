import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { parseCabinetWatcherXlsx } from "@/lib/bunseki/cabinetWatcher";
import { buildCpiItemsData, parseCpiCsv } from "@/lib/bunseki/cpiItems";
import {
  buildDecisionLines,
  type BuildDecisionLinesInput,
} from "@/lib/bunseki/decisionLines";
import {
  SOURCE_INFO as LAND_SOURCE_INFO,
  parseLandPriceZip,
  type LandPriceData,
} from "@/lib/bunseki/landPrice";
import { decodeShiftJis } from "@/lib/bunseki/marketParsers";
import { parseMlitHousingXlsx } from "@/lib/bunseki/mlitHousing";

const FIXTURES_DIR = path.join(__dirname, "fixtures", "bunseki");
const SRC_DIR = path.join(__dirname, "..", "src", "lib", "bunseki");

const FORBIDDEN_WORDS = [
  "上がる",
  "下がる",
  "買い時",
  "売り時",
  "おすすめ",
  "見込み",
  "目標",
  "予測",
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

function makeDailyHistory(
  days: number,
  endDate: string,
  fn: (i: number) => number,
) {
  const endMs = Date.parse(`${endDate}T00:00:00Z`);
  return Array.from({ length: days }, (_, idx) => {
    const dt = new Date(endMs - (days - 1 - idx) * 86_400_000);
    return { date: dt.toISOString().slice(0, 10), value: fn(idx) };
  });
}

function makeFixtureInput(): BuildDecisionLinesInput {
  const fetchedAt = "2026-12-05T03:00:00.000Z";
  const mlitBase = parseMlitHousingXlsx(
    readFixture("mlit-housing-sample.xlsx"),
    "https://www.mlit.go.jp/totikensangyo/content/001473668.xlsx",
    fetchedAt,
  );
  const mlit = {
    ...mlitBase,
    byScope: {
      ...mlitBase.byScope,
      東京都: mlitBase.series.aichi,
      中国地方: mlitBase.series.national,
    },
  };
  const watcher = parseCabinetWatcherXlsx(
    readFixture("cabinet-watcher-sa-sample.xlsx"),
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

  const y25 = parseLandPriceZip(readFixture("land-price-aichi-2025.zip"), 2025);
  const y26 = parseLandPriceZip(readFixture("land-price-aichi-2026.zip"), 2026);
  const land: LandPriceData = {
    source: LAND_SOURCE_INFO,
    prefCode: 23,
    prefName: "愛知県",
    fetchedAt,
    from: "2025-07-01",
    to: "2026-07-01",
    fromYear: 2025,
    toYear: 2026,
    yearCount: 2,
    years: [y25, y26],
    pref: {
      priceMedian: [
        { year: 2025, value: y25.pref.medianPriceYenPerSqm, n: y25.pref.n },
        { year: 2026, value: y26.pref.medianPriceYenPerSqm, n: y26.pref.n },
      ],
      yoyMean: [
        { year: 2025, value: y25.pref.meanYoyPct!, n: y25.pref.yoyCount },
        { year: 2026, value: y26.pref.meanYoyPct!, n: y26.pref.yoyCount },
      ],
      yoyMedian: [
        { year: 2025, value: y25.pref.medianYoyPct!, n: y25.pref.yoyCount },
        { year: 2026, value: y26.pref.medianYoyPct!, n: y26.pref.yoyCount },
      ],
    },
    nagoya: {
      priceMedian: [
        {
          year: 2025,
          value: y25.nagoya!.medianPriceYenPerSqm,
          n: y25.nagoya!.n,
        },
        {
          year: 2026,
          value: y26.nagoya!.medianPriceYenPerSqm,
          n: y26.nagoya!.n,
        },
      ],
      yoyMean: [
        { year: 2025, value: y25.nagoya!.meanYoyPct!, n: y25.nagoya!.yoyCount },
        { year: 2026, value: y26.nagoya!.meanYoyPct!, n: y26.nagoya!.yoyCount },
      ],
      yoyMedian: [
        {
          year: 2025,
          value: y25.nagoya!.medianYoyPct!,
          n: y25.nagoya!.yoyCount,
        },
        {
          year: 2026,
          value: y26.nagoya!.medianYoyPct!,
          n: y26.nagoya!.yoyCount,
        },
      ],
    },
  };

  const usdjpy = makeDailyHistory(400, "2026-12-04", (i) =>
    i >= 390 ? 150 + (i - 389) * 0.9 : 150 + Math.sin(i * 0.15) * 1.5,
  );
  const us10y = makeDailyHistory(
    400,
    "2026-12-04",
    (i) => 4.2 + Math.sin(i * 0.12) * 0.25,
  );
  const jp10y = makeDailyHistory(
    400,
    "2026-12-04",
    (i) => 0.8 + (i / 400) * 0.4,
  );

  return {
    todayJst: "2026-12-05",
    usdjpy: { ok: true, data: usdjpy },
    us10y: { ok: true, data: us10y },
    jp10y: { ok: true, data: jp10y },
    mlitHousing: { ok: true, data: mlit },
    landPrice: { ok: true, data: land },
    cabinetWatcher: { ok: true, data: watcher },
    cpiItems: { ok: true, data: cpi },
  };
}

describe("decisionLines", () => {
  it("builds 7 single-line decision items without forbidden words when all sources succeed", () => {
    const res = buildDecisionLines(makeFixtureInput());

    expect(res.failed).toEqual([]);
    expect(res.lines).toHaveLength(7);
    expect(res.lines.map((l) => l.group)).toEqual([
      "move",
      "asset",
      "loan",
      "purchase",
      "deadline",
      "business",
      "estate",
    ]);

    for (const line of res.lines) {
      expect(line.text.length).toBeGreaterThan(10);
      expect(line.text).not.toContain("\n");
      expect(line.short.length).toBeGreaterThan(4);
      expect(line.short.length).toBeLessThanOrEqual(60);
      expect(line.short).not.toContain("\n");
      expect(line.short).not.toContain("／");
      expect(line.short).not.toContain("占い上の目安");
      expect(line.short).not.toContain("投資助言ではありません");
      expect(line.detailAnchor.startsWith("#")).toBe(true);
      expect(["#move", "#asset", "#economy", "#deadline", "#estate"]).toContain(
        line.detailAnchor,
      );
      expect(line.sources.length).toBeGreaterThanOrEqual(1);
      for (const word of FORBIDDEN_WORDS) {
        expect(
          line.text,
          `line ${line.id} must not contain ${word}`,
        ).not.toContain(word);
        expect(
          line.short,
          `line ${line.id} short must not contain ${word}`,
        ).not.toContain(word);
      }
    }

    // move is marked astrology: true; others are not
    const moveLine = res.lines.find((l) => l.group === "move")!;
    expect(moveLine.astrology).toBe(true);
    expect(moveLine.text).toContain("占い上の目安");
    expect(moveLine.short).toMatch(/^次の目安は\d+\/\d+（.）.+（あと\d+日）$/);
    expect(res.details.move.secondary).not.toBeNull();
    expect(
      res.details.move.secondary!.date > res.details.move.primary!.date,
    ).toBe(true);

    // asset
    const assetLine = res.lines.find((l) => l.group === "asset")!;
    expect(assetLine.short).toMatch(
      /^直近の動きは(大きめ|通常の範囲)。次の区切りは\d+\/\d+（あと\d+日）$/,
    );

    // loan explicitly states Flat35 is not shown
    const loanLine = res.lines.find((l) => l.group === "loan")!;
    expect(loanLine.text).toContain("フラット35の金利は載せていません");
    expect(loanLine.text).toContain("n=");
    expect(loanLine.short).toMatch(
      /^過去5年では(高い方|低い方|いつもの範囲)（日本の長期金利 \d+\.\d{2}%）$/,
    );

    // business never uses 仕入れの目安 (default region: Tokyo -> 南関東)
    const bizLine = res.lines.find((l) => l.group === "business")!;
    expect(bizLine.cardLabel).toBe("景況感");
    expect(bizLine.text).not.toContain("仕入れの目安");
    expect(bizLine.text).toContain("現状判断DI");
    expect(bizLine.text).toContain("先行き判断DI");
    expect(bizLine.short).toMatch(
      /^南関東の街の景況感は、過去5年では(高い方|低い方|いつもの範囲)$/,
    );

    // purchase includes both automobiles and household-durables
    const purchaseLine = res.lines.find((l) => l.group === "purchase")!;
    expect(purchaseLine.text).toContain("自動車");
    expect(purchaseLine.text).toContain("家庭用耐久財");
    expect(purchaseLine.short).toContain("自動車の物価は前年より");
    expect(purchaseLine.short).toMatch(/家電(も|は)(高い|低い|前年と同水準)/);
    expect(res.details.purchase.items).toHaveLength(4);

    // deadline
    const dlLine = res.lines.find((l) => l.group === "deadline")!;
    expect(dlLine.text).toContain("あと73日");
    expect(dlLine.short).toBe("次の期限は確定申告。受付は2/16から（あと73日）");
    expect(res.details.deadline.notShown).toHaveLength(3);

    // estate (default region: Tokyo -> 東京都)
    const estateLine = res.lines.find((l) => l.group === "estate")!;
    expect(estateLine.cardLabel).toBe("不動産");
    expect(estateLine.text).toContain("マンション指数");
    expect(estateLine.text).toContain("地価");
    expect(estateLine.text).toContain("地点");
    expect(estateLine.short).toContain("東京都のマンション価格は");
    expect(estateLine.short).toMatch(/地価(も|は)/);
    expect(res.details.estate.housing).not.toBeNull();
    expect(res.details.estate.housingScope).toBe("pref");
    expect(res.details.estate.housingLabel).toBe("東京都");
    expect(res.details.estate.landPriceYears).toHaveLength(2);
  });

  it("includes scope note for regional housing (Shimane) and marks failed land price", () => {
    const base = makeFixtureInput();
    const res = buildDecisionLines({
      ...base,
      region: {
        prefCode: 32,
        prefName: "島根県",
        city: "松江",
        watcherRegionKey: "chugoku",
        watcherRegionLabel: "中国",
      },
      landPrice: { ok: false, reason: "取得できませんでした" },
    });

    const bizLine = res.lines.find((l) => l.group === "business")!;
    expect(bizLine.short).toContain("中国の街の景況感は");

    const estateLine = res.lines.find((l) => l.group === "estate")!;
    expect(estateLine.short).toContain("中国地方のマンション価格は");
    expect(estateLine.short).toContain("（中国地方の値）");
    expect(estateLine.text).toContain(
      "（中国地方の値。この県の系列は公表されていません）",
    );
    expect(estateLine.short).not.toContain("地価");
    expect(res.failed.some((f) => f.label === "この県の地価")).toBe(true);
  });

  it("moves failed sources into failed list and keeps offline calendar/deadline lines", () => {
    const fail = { ok: false as const, reason: "取得できませんでした" };
    const res = buildDecisionLines({
      todayJst: "2026-12-05",
      usdjpy: fail,
      us10y: fail,
      jp10y: fail,
      mlitHousing: fail,
      landPrice: fail,
      cabinetWatcher: fail,
      cpiItems: fail,
    });

    // Only move & deadline succeed without network
    expect(res.lines.map((l) => l.group)).toEqual(["move", "deadline"]);
    expect(res.failed.map((f) => f.id)).toEqual([
      "asset",
      "loan",
      "purchase",
      "business",
      "estate",
    ]);
    for (const f of res.failed) {
      expect(f.label.length).toBeGreaterThan(0);
    }
  });

  it("contains no 'use client' or forbidden predictive words in new G3b modules", () => {
    const files = [
      "decisionStats.ts",
      "deadlines.ts",
      "movementTiming.ts",
      "rebalanceHints.ts",
      "decisionLines.ts",
    ];
    for (const file of files) {
      const src = fs.readFileSync(path.join(SRC_DIR, file), "utf8");
      expect(src, `${file} must not have use client`).not.toContain(
        "use client",
      );
      for (const word of FORBIDDEN_WORDS) {
        expect(src, `${file} must not contain "${word}"`).not.toContain(word);
      }
    }
  });
});
