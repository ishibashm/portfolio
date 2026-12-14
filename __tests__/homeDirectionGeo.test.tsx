/**
 * ホームの「方位×地理」の盤。
 *
 * - 方位の割り当ては判定と同じ（真北・伝統区分。`directionFromBearing`）
 * - 家賃・空き家は同梱の統計の写しから。外へ取りに行かない
 * - 吉凶の文と実測の文は別に返し、点数にしない
 * - 盤の 9 マスの並び（北が上）と、マスから「その方位で街を探す」へ
 */
import fs from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";

import { DirectionGeoBoard } from "@/components/home/DirectionGeoBoard";
import { AREAS } from "@/lib/areaContent";
import { STAR_NAMES } from "@/lib/kigakuContent";
import {
  __resetDirectionGeoCacheForTests,
  compassCells,
  directionPlaces,
  formatManYen,
  formatVacancy,
  placeFacts,
  stripPrefName,
  summarizeDirectionGeo,
} from "@/lib/home/directionGeo";
import { buildTodayBoard } from "@/lib/todayDirections";
import type { NationalWeather } from "@/lib/todayWeather/national";
import { CITY_ORIGINS, TOKYO_ORIGIN } from "@/lib/todayWeather/origin";
import {
  bearingBetween,
  DIRECTION_LABELS,
  directionFromBearing,
  type CompassDirection,
} from "@/utils/directionGeo";

const NOW = new Date("2026-12-13T09:00:00+09:00");

afterEach(() => __resetDirectionGeoCacheForTests());

function weather(): NationalWeather {
  const city = (prefectureCode: number, name: string, pop: number) => ({
    city: name,
    areaName: name,
    prefectureCode,
    today: { date: "2026-12-13", weather: "くもり 時々 雨", max: 10, min: 2 },
    pop,
  });
  return {
    reportDatetime: "2026-12-13T05:00:00+09:00",
    cities: [
      city(4, "仙台", 20),
      city(27, "大阪", 70),
      city(13, "東京", 60),
      city(1, "札幌", 30),
    ],
  };
}

describe("directionPlaces", () => {
  const places = directionPlaces(TOKYO_ORIGIN, weather());

  it("八方位を必ず全部返す（空の方位も落とさない）", () => {
    expect(places.map((p) => p.direction).sort()).toEqual(
      ["N", "NE", "E", "SE", "S", "SW", "W", "NW"].sort(),
    );
    const naha = directionPlaces(
      CITY_ORIGINS.find((c) => c.slug === "naha")!,
      null,
    );
    expect(naha).toHaveLength(8);
    expect(naha.some((p) => p.nearest === null && p.count === 0)).toBe(true);
  });

  it("近い街の方位は判定と同じ真北・伝統区分で決まっている", () => {
    for (const p of places) {
      if (!p.nearest) continue;
      const area = AREAS.find(
        (a) => a.city === p.nearest!.name || a.full.endsWith(p.nearest!.name),
      );
      if (!area) continue;
      const bearing = bearingBetween(
        TOKYO_ORIGIN.lat,
        TOKYO_ORIGIN.lon,
        area.lat,
        area.lon,
      );
      expect(directionFromBearing(bearing, "traditional")).toBe(p.direction);
    }
  });

  it("天気は同じ方位にある地図の都市（起点そのものは入れない）", () => {
    const sw = places.find((p) => p.direction === "SW")!;
    expect(sw.weather).toMatchObject({ city: "大阪", pop: 70 });
    expect(places.some((p) => p.weather?.city === "東京")).toBe(false);
  });

  it("マスの行き先は起点と方位を渡した『方位で街を探す』", () => {
    const ne = places.find((p) => p.direction === "NE")!;
    expect(ne.searchHref).toBe(
      `/relocation/arbitrage?baseLat=${TOKYO_ORIGIN.lat}&baseLon=${TOKYO_ORIGIN.lon}&direction=NE`,
    );
  });

  it("家賃と空き家率は統計の写しから組める", () => {
    expect(places.filter((p) => p.monthlyRent !== null).length).toBeGreaterThan(
      4,
    );
    expect(places.filter((p) => p.vacancyRate !== null).length).toBeGreaterThan(
      4,
    );
  });
});

describe("書式", () => {
  it("県名を外す（京都の字で切らない）", () => {
    expect(stripPrefName("千葉県柏市")).toBe("柏市");
    expect(stripPrefName("京都府京都市中京区")).toBe("京都市中京区");
    expect(stripPrefName("板橋区")).toBe("板橋区");
  });
  it("万円と％", () => {
    expect(formatManYen(51402)).toBe("5.1万円");
    expect(formatManYen(null)).toBeNull();
    expect(formatVacancy(0.1149)).toBe("11%");
  });
});

describe("summarizeDirectionGeo", () => {
  const board = buildTodayBoard(NOW);
  const places = directionPlaces(TOKYO_ORIGIN, weather());

  it("登録なし：全員に共通で避けたい方位だけを言い、吉は本命星次第と断る", () => {
    const s = summarizeDirectionGeo({
      places,
      labels: DIRECTION_LABELS,
      common: board.common,
      personal: null,
    });
    for (const c of board.common)
      expect(s.koyomi).toContain(`${c.label}（${c.reason}）`);
    expect(s.koyomi).toContain("本命星ごとに違います");
    expect(s.facts).toEqual([]);
    expect(s.focus).toBeNull();
  });

  it("登録あり：吉方位 → その方位の街 → 実測を、暦の文と別の文で返す", () => {
    const star = board.stars.find((x) => x.lucky.length > 0)!;
    const s = summarizeDirectionGeo({
      places,
      labels: DIRECTION_LABELS,
      common: board.common,
      personal: { name: star.name, lucky: star.lucky },
    });
    expect(s.focus).toBe(star.lucky[0]);
    expect(s.koyomi).toContain(`${star.name}の吉方位は`);
    expect(s.koyomi).toContain("伝統的な見方");
    const first = places.find((p) => p.direction === star.lucky[0])!;
    expect(s.facts[0]).toBe(placeFacts(first, DIRECTION_LABELS[star.lucky[0]]));
    // 実測の文に吉凶の言葉を混ぜない（合算しない）
    for (const fact of s.facts) expect(fact).not.toMatch(/吉|凶|殺/);
  });

  it("空の方位は『街が無い』と断定せず、統計の範囲の話として書く", () => {
    const empty = { ...places[0], nearest: null, count: 0 };
    expect(placeFacts(empty, "北")).toBe(
      "北は150km圏の統計に市区町村がありません",
    );
  });
});

describe("DirectionGeoBoard", () => {
  const board = buildTodayBoard(NOW);
  const places = directionPlaces(TOKYO_ORIGIN, weather());
  const stars = Object.fromEntries(
    Object.keys(DIRECTION_LABELS).map((d) => [
      d,
      STAR_NAMES[board.board[d as CompassDirection]].slice(0, 2),
    ]),
  ) as Record<CompassDirection, string>;
  const cellsFor = (lucky: CompassDirection[] | null) =>
    compassCells({
      places,
      labels: DIRECTION_LABELS,
      stars,
      common: board.common,
      lucky: lucky ?? [],
      fallbackHref: "/relocation/arbitrage",
    });

  it("北が上の 3×3。8 方位のマスは街を探す画面へ（先読みしない）", () => {
    const html = renderToStaticMarkup(
      <DirectionGeoBoard
        board={board}
        cells={cellsFor(null)}
        places={places}
        origin={TOKYO_ORIGIN}
        centerWeather={{
          text: "くもり",
          short: "くもり",
          temps: "最低7℃",
          nearestCity: null,
        }}
        personal={null}
      />,
    );
    expect(html.match(/&amp;direction=(N|NE|E|SE|S|SW|W|NW)"/g)).toHaveLength(
      8,
    );
    const order = ["NW", "N", "NE", "W", "E", "SW", "S", "SE"].map((d) =>
      html.indexOf(`direction=${d}"`),
    );
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(html).toContain("今日の日盤（全国共通、北が上）");
    expect(html).toContain("起点");
    expect(html).toContain("生年月日を登録して吉方位を出す");
    expect(html).toContain("足し合わせていません");
    // 避けたい方位のマスには理由を出す
    for (const c of board.common)
      expect(html).toContain(`避けたい方位（${c.reason}）`);
    // 縦書きに落ちない保険をマスに持つ
    expect(html).toContain("writing-mode:horizontal-tb");
  });

  it("登録ありなら吉の札と、その方位で街を探す案内を出す", () => {
    const star = board.stars.find((x) => x.lucky.length > 0)!;
    const html = renderToStaticMarkup(
      <DirectionGeoBoard
        board={board}
        cells={cellsFor(star.lucky)}
        places={places}
        origin={TOKYO_ORIGIN}
        centerWeather={null}
        personal={{ star: star.star, name: star.name, lucky: star.lucky }}
      />,
    );
    expect(html).toContain(`${DIRECTION_LABELS[star.lucky[0]]}で街を探す`);
    expect(html).toContain("あなたの吉方位");
    expect(html).not.toContain("生年月日を登録して吉方位を出す");
  });
});

describe("置き方と費用", () => {
  const src = (p: string) =>
    fs.readFileSync(path.join(__dirname, "..", p), "utf8");

  it("方位×地理は外部 API も DB も使わない（同梱の写しと取得済みの天気だけ）", () => {
    const lib = src("src/lib/home/directionGeo.ts");
    expect(lib).not.toMatch(/\bfetch\(|prisma|marketFetch|cached\(/);
    expect(lib).toContain('from "@/data/housingStats.json"');
  });

  it("要点の札の先頭に盤を置く（最初の画面に入る）", () => {
    const tiles = src("src/components/home/TodayTiles.tsx");
    const at = tiles.indexOf("<DirectionGeoBoard");
    expect(at).toBeGreaterThan(-1);
    expect(at).toBeLessThan(tiles.indexOf("<KoyomiCard"));
  });

  it("星図はインラインでも高さの上限を持ち、円盤と紋は属性で大きさを決める", () => {
    const plate = src("src/components/home/TodayLoveOutlookPlate.tsx");
    expect(plate).toMatch(/height: "clamp\(/);
    const love = src("src/components/home/TodayLoveOutlook.tsx");
    expect(love).toMatch(
      /viewBox="-18 -18 36 36"\s+width=\{24\}\s+height=\{24\}/,
    );
    expect(love).toContain('writingMode: "horizontal-tb"');
  });
});
