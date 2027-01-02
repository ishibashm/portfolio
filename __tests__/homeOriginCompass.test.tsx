/**
 * ホームの起点の切り替えと、スマホのミニ方位盤。
 *
 * - 起点は `?from=` で 10 都市・47 都道府県・登録地を選べる。指定が無ければ
 *   登録地、無ければ東京（今までと同じ順）
 * - 起点を変えると、盤のマス（最寄りの街・リンクの起点）が変わる
 * - ミニ方位盤のマスは 3 行だけ。押すと詳細カードが切り替わる（aria-pressed）
 */
import { readFileSync } from "node:fs";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { homeOriginRewritePath } from "@/lib/homeOriginRewrite";

import { MobileCompass, nameSizeClass } from "@/components/home/MobileCompass";
import {
  compassCells,
  defaultCompassSelection,
  directionPlaces,
  shortMunicipalityName,
  type CompassCell,
} from "@/lib/home/directionGeo";
import {
  originChoiceGroups,
  prefOrigin,
  resolveHomeOrigin,
} from "@/lib/home/homeOrigin";
import { STAR_NAMES } from "@/lib/kigakuContent";
import { buildTodayBoard } from "@/lib/todayDirections";
import { CITY_ORIGINS, TOKYO_ORIGIN } from "@/lib/todayWeather/origin";
import { DIRECTION_LABELS, type CompassDirection } from "@/utils/directionGeo";

afterEach(cleanup);

const NOW = new Date("2026-12-13T09:00:00+09:00");
const board = buildTodayBoard(NOW);
const stars = Object.fromEntries(
  Object.keys(DIRECTION_LABELS).map((d) => [
    d,
    STAR_NAMES[board.board[d as CompassDirection]].slice(0, 2),
  ]),
) as Record<CompassDirection, string>;

function cellsAt(origin = TOKYO_ORIGIN, lucky: CompassDirection[] = []) {
  return compassCells({
    places: directionPlaces(origin, null),
    labels: DIRECTION_LABELS,
    stars,
    common: board.common,
    lucky,
    fallbackHref: "/relocation/arbitrage",
  });
}

describe("起点の選び方", () => {
  const registered = {
    lat: 35.0,
    lon: 135.7,
    name: "京都の家",
    slug: "registered",
  };

  it("10 都市は今までどおり、47 都道府県は県コードで選べる", () => {
    expect(resolveHomeOrigin("osaka", null).name).toBe("大阪");
    expect(resolveHomeOrigin("27", null).slug).toBe("osaka");
    const kobe = resolveHomeOrigin("28", null);
    expect(kobe).toMatchObject({ name: "神戸", slug: "28", code: 28 });
    expect(kobe.lat).toBeGreaterThan(34);
    expect(kobe.lat).toBeLessThan(35.5);
  });

  it("指定が無い・読めないときは登録地、無ければ東京", () => {
    expect(resolveHomeOrigin(undefined, registered)).toBe(registered);
    expect(resolveHomeOrigin("registered", registered)).toBe(registered);
    expect(resolveHomeOrigin("99", registered)).toBe(registered);
    expect(resolveHomeOrigin("abc", null)).toBe(TOKYO_ORIGIN);
    expect(prefOrigin(0)).toBeUndefined();
  });

  it("選択肢は登録地・主要 10 都市・残りの 37 都道府県（重複なし）", () => {
    const groups = originChoiceGroups(registered);
    expect(groups.map((g) => g.label)).toEqual([
      "登録地",
      "主要都市",
      "都道府県（県庁所在地）",
    ]);
    const values = groups.flatMap((g) => g.choices.map((c) => c.value));
    expect(new Set(values).size).toBe(values.length);
    expect(groups[1].choices).toHaveLength(10);
    expect(groups[2].choices).toHaveLength(37);
    // どの値も、選ぶと同じ起点に戻る
    for (const v of values)
      expect(resolveHomeOrigin(v, registered).slug).toBe(v);
    expect(originChoiceGroups(null)[0].label).toBe("主要都市");
  });
});

describe("起点を変えると盤が変わる", () => {
  it("東京と大阪で最寄りの街とリンクの起点が入れ替わる", () => {
    const tokyo = cellsAt(TOKYO_ORIGIN);
    const osaka = cellsAt(CITY_ORIGINS.find((c) => c.slug === "osaka")!);
    const names = (cs: CompassCell[]) => cs.map((c) => c.place?.full ?? "");
    expect(names(tokyo)).not.toEqual(names(osaka));
    expect(osaka.every((c) => c.href.includes("baseLat=34."))).toBe(true);
    expect(tokyo.every((c) => c.href.includes("baseLat=35."))).toBe(true);
  });
});

describe("短い自治体名", () => {
  it.each([
    ["豊島区", "豊島"],
    ["港区", "港"],
    ["島尻郡与那原町", "与那原"],
    ["札幌市中央区", "中央"],
    ["福岡市西区", "西区"],
    ["大和高田市", "大和高田"],
  ])("%s → %s", (full, short) => {
    expect(shortMunicipalityName(full)).toBe(short);
  });

  it("字数で字の大きさを下げる（省略しない）", () => {
    expect(nameSizeClass("港")).toBe("text-[15px]");
    expect(nameSizeClass("大和高田")).toBe("text-sm");
    expect(nameSizeClass("いちき串木")).toBe("text-sm");
    expect(nameSizeClass("いちき串木野")).toBe("text-[12px]");
  });
});

describe("最初に開く方位", () => {
  it("吉方位があればその 1 つ目、無ければ避けたい方位以外", () => {
    const cells = cellsAt();
    const first = defaultCompassSelection(cells);
    expect(cells.find((c) => c.direction === first)?.avoid).toBeNull();
    const lucky = cells.find((c) => !c.avoid)!.direction;
    const withLucky = cellsAt(TOKYO_ORIGIN, [lucky]);
    expect(defaultCompassSelection(withLucky)).toBe(lucky);
  });
});

describe("MobileCompass", () => {
  const center = {
    name: "東京",
    star: "三碧",
    weather: "くもり",
    emoji: "☁️",
    temp: "最低7℃",
    nearestCity: null,
  };

  it("マスは 3 行だけで、押すと詳細カードが切り替わる", () => {
    const cells = cellsAt();
    const initial = defaultCompassSelection(cells);
    render(<MobileCompass cells={cells} center={center} initial={initial} />);
    const buttons = screen.getAllByRole("button");
    expect(buttons).toHaveLength(8);
    for (const b of buttons)
      expect(b.querySelectorAll("[data-mini-line]")).toHaveLength(3);
    const pressed = buttons.filter(
      (b) => b.getAttribute("aria-pressed") === "true",
    );
    expect(pressed).toHaveLength(1);
    expect(pressed[0].getAttribute("data-mini-cell")).toBe(initial);

    const other = cells.find((c) => c.direction !== initial)!;
    fireEvent.click(
      buttons.find(
        (b) => b.getAttribute("data-mini-cell") === other.direction,
      )!,
    );
    expect(
      screen
        .getByRole("heading", { name: /選択中の方位/ })
        .textContent?.includes(other.label),
    ).toBe(true);
    expect(
      screen
        .getByRole("link", { name: `${other.label}で街を探す →` })
        .getAttribute("href"),
    ).toBe(other.href);
    expect(
      buttons
        .find((b) => b.getAttribute("data-mini-cell") === other.direction)!
        .getAttribute("aria-pressed"),
    ).toBe("true");
  });

  it("詳細カードは伝統の見方と実測を分け、避けたい方位は理由を書く", () => {
    const cells = cellsAt();
    const avoid = cells.find((c) => c.avoid)!;
    render(
      <MobileCompass cells={cells} center={center} initial={avoid.direction} />,
    );
    expect(screen.getByText("伝統の見方")).toBeTruthy();
    expect(screen.getByText("実測データ")).toBeTruthy();
    expect(screen.getByText(`避けたい方位（${avoid.avoid}）`)).toBeTruthy();
  });
});

describe("置き方", () => {
  it("ホームは県コードと登録地も解ける起点の解決を使う", () => {
    const main = readFileSync("src/components/home/HomeMain.tsx", "utf8");
    expect(main).toContain("<OriginPicker");
    for (const file of [
      "src/app/home-origin/[slug]/page.tsx",
      "src/app/home-origin/registered/page.tsx",
    ])
      expect(readFileSync(file, "utf8")).toContain("resolveHomeOrigin(");
  });
  it("選択欄に出る県コードは、匿名でもその起点の頁へ振り分ける", () => {
    const values = originChoiceGroups(null).flatMap((g) =>
      g.choices.map((c) => c.value),
    );
    expect(values).toHaveLength(47);
    for (const value of values)
      expect(homeOriginRewritePath("/", value, false)).toBe(
        `/home-origin/${value}`,
      );
    expect(homeOriginRewritePath("/", "01", false)).toBe(
      "/home-origin/sapporo",
    );
    expect(homeOriginRewritePath("/", "02", false)).toBe("/home-origin/2");
    for (const bad of ["0", "48", "99", "nope", "registered"])
      expect(homeOriginRewritePath("/", bad, false)).toBeNull();
  });
  it("天気と方位の中の選択欄はフォームにしない（入力を持たない約束）", () => {
    const tiles = readFileSync("src/components/home/TodayTiles.tsx", "utf8");
    expect(tiles).toMatch(/<OriginPicker[\s\S]*?asForm=\{false\}/);
  });
  it("右下のしるべは経済の注記を避ける", () => {
    const tiles = readFileSync("src/components/home/TodayTiles.tsx", "utf8");
    expect(tiles).toMatch(/data-shirube-avoid[\s\S]{0,200}FRB H\.10/);
  });
});

describe("しるべの下端の床（findPerches / freeBottomSpan）", () => {
  it("注記に掛かる区間を外し、定位置（右）に近い空きへ寄せる", async () => {
    const { findPerches, freeBottomSpan } =
      await import("@/components/guide/shirubePerch");
    const [bottom] = findPerches(
      [],
      { width: 1700, height: 900 },
      {
        actorWidth: 82,
        actorHeight: 175,
        edgeMarginPx: 16,
        rightEdgeMarginPx: 7,
        contentLeftPx: 256,
        avoidRects: [{ left: 1104, right: 1645, top: 240, bottom: 833 }],
      },
    );
    expect(bottom).toMatchObject({ kind: "bottom", left: 272, right: 1104 });
    // 8px 未満のかすりは塞がない
    expect(
      freeBottomSpan(
        0,
        1000,
        725,
        900,
        [{ left: 0, right: 900, top: 600, bottom: 731 }],
        98,
      ),
    ).toEqual([0, 1000]);
    // どこも空いていなければ全幅のまま（しるべを消さない）
    expect(
      freeBottomSpan(
        0,
        1000,
        725,
        900,
        [{ left: 0, right: 1000, top: 600, bottom: 900 }],
        98,
      ),
    ).toEqual([0, 1000]);
  });
});
