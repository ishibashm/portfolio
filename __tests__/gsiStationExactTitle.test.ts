import { afterEach, describe, expect, it, vi } from "vitest";
import { lookupGsi, pickGsiFeature } from "@/lib/gsiGeocode";

/*
  `/api/geocode?q=東京駅` が札幌の座標を返していた件。

  ## 何が起きていたか

  国土地理院の住所検索（`msearch.gsi.go.jp/address-search/AddressSearch`）は、
  **入力に近い順に並べて返さない。**2026-12-09 の実測で `東京駅` は 53 件返り、
  先頭から 48 件は「北海道札幌市東区」「北海道東神楽町東」のように入力の一部
  （東）しか含まない地名だった。駅そのもの（title が `東京駅`）は 49 件目から。

  `lookupGsi` は先頭（`json[0]`）を採っていたので、札幌市東区の座標
  （43.076, 141.364）を返していた。`名古屋駅` は千葉県成田市名古屋、
  `大阪駅` は福島県二本松市大坂、`渋谷駅` は福島県猪苗代町渋谷。
  `京都駅` は京都市の代表点、`札幌駅` は札幌市の代表点だった。

  ## 見張ること

  1. 駅名（`駅` で終わる入力）は、title が入力と完全に一致する候補を採る。
     先頭を採る旧実装に戻すと、下の「先頭の緯度ではない」で落ちる
  2. `駅` の付かない地名は、これまでどおり先頭を採る。`池袋` の先頭は正しい
     「東京都豊島区池袋」で、title が `池袋` だけの候補は横浜市中区にある
  3. 一致する候補が無ければ先頭（旧挙動）。座標を読めない一致候補も先頭
*/

type F = {
  geometry?: { coordinates?: [number, number] };
  properties?: { title?: string };
};

/** GSI の体裁（GeoJSON。[経度, 緯度] の順） */
function f(title: string, lon: number, lat: number): F {
  return { geometry: { coordinates: [lon, lat] }, properties: { title } };
}

function point(
  x:
    | {
        geometry?: { coordinates?: unknown };
      }
    | undefined,
): { lat: number; lon: number } {
  const c = x?.geometry?.coordinates;
  if (!Array.isArray(c) || c.length < 2) throw new Error("座標が無い");
  const [lon, lat] = c;
  if (typeof lat !== "number" || typeof lon !== "number") {
    throw new Error("座標が数値でない");
  }
  return { lat, lon };
}

/*
  2026-12-09 に国土地理院が `東京駅` に返した並びから抜粋。
  駅そのものの前に、入力を含むだけの交番が来る。
*/
const TOKYO_STATION: F[] = [
  f("北海道札幌市東区", 141.363617, 43.076111),
  f("北海道東神楽町東", 142.432129, 43.681801),
  f("北海道佐呂間町東", 143.788956, 43.999634),
  f("東京都渋谷区東", 139.708405, 35.655392),
  f("丸の内警察署東京駅前交番", 139.76556506, 35.68064139),
  f("東京駅", 139.766216620278, 35.6812588186111),
  f("東京駅", 139.764786427778, 35.6777242777778),
];

const IKEBUKURO: F[] = [
  f("東京都豊島区池袋", 139.712799, 35.735374),
  f("神奈川県横浜市中区池袋", 139.648926, 35.420589),
  f("池袋", 139.648926226569, 35.4205894069253),
];

/*
  同じ日の実測。各駅の先頭（別の地名）と、title が駅名そのものの候補。
  先頭を採ると wrong の緯度になり、このテストは落ちる。
*/
const OTHER_STATIONS: {
  q: string;
  first: F;
  exact: F;
}[] = [
  {
    q: "名古屋駅",
    first: f("千葉県成田市名古屋", 140.361542, 35.852509),
    exact: f("名古屋駅", 136.881242375833, 35.1709551480556),
  },
  {
    q: "大阪駅",
    first: f("福島県二本松市大坂", 140.366119, 37.582809),
    exact: f("大阪駅", 135.493595363333, 34.7025416419444),
  },
  {
    q: "京都駅",
    first: f("京都府京都市", 135.768112, 35.011669),
    exact: f("京都駅", 135.758484111111, 34.9853068888889),
  },
  {
    q: "札幌駅",
    first: f("北海道札幌市", 141.354401, 43.062077),
    exact: f("札幌駅", 141.351173694444, 43.0686718333333),
  },
  {
    q: "渋谷駅",
    first: f("福島県猪苗代町渋谷", 140.126053, 37.59515),
    exact: f("渋谷駅", 139.702940104722, 35.658767585),
  },
];

describe("駅名は title が一致する候補を採る", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("東京駅は札幌市東区でも交番でもなく、最初の「東京駅」", () => {
    const p = point(pickGsiFeature("東京駅", TOKYO_STATION));
    expect(p.lat).toBeCloseTo(35.6812588186111, 6);
    expect(p.lon).toBeCloseTo(139.766216620278, 6);
    /* 先頭（札幌市東区）。**ここが本題。**旧実装はこちらを返して落ちる */
    expect(p.lat).not.toBeCloseTo(43.076111, 3);
    /* 駅名を含むだけの交番。部分一致を採るとこちらになる */
    expect(p.lat).not.toBeCloseTo(35.68064139, 5);
  });

  it.each(OTHER_STATIONS)(
    "$q は先頭の地名ではなく駅そのもの",
    ({ q, first, exact }) => {
      const p = point(pickGsiFeature(q, [first, exact]));
      const want = point(exact);
      const wrong = point(first);
      expect(p.lat).toBeCloseTo(want.lat, 6);
      expect(p.lon).toBeCloseTo(want.lon, 6);
      expect(p.lat).not.toBeCloseTo(wrong.lat, 3);
    },
  );

  it("前後と途中の空白は無視して比べる", () => {
    const spaced = [
      TOKYO_STATION[0],
      f("東京 駅", 139.766216620278, 35.6812588186111),
    ];
    const p = point(pickGsiFeature(" 東京駅　", spaced));
    expect(p.lat).toBeCloseTo(35.6812588186111, 6);
  });

  it("lookupGsi を通しても東京駅の座標を返す", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify(TOKYO_STATION), { status: 200 }),
    );
    const r = await lookupGsi("東京駅");
    expect(r.kind).toBe("ok");
    if (r.kind === "ok") {
      expect(r.point.lat).toBeCloseTo(35.6812588186111, 6);
      expect(r.point.lon).toBeCloseTo(139.766216620278, 6);
      expect(r.point.lat).not.toBeCloseTo(43.076111, 3);
    }
  });
});

describe("駅名以外はこれまでどおり先頭を採る", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("池袋は先頭の東京都豊島区池袋のまま（title が池袋だけの横浜に飛ばない）", () => {
    const p = point(pickGsiFeature("池袋", IKEBUKURO));
    expect(p.lat).toBeCloseTo(35.735374, 6);
    expect(p.lon).toBeCloseTo(139.712799, 6);
    expect(p.lat).not.toBeCloseTo(35.420589, 3);
  });

  it("駅名でも一致する候補が無ければ先頭", () => {
    const noExact = TOKYO_STATION.filter(
      (x) => x.properties?.title !== "東京駅",
    );
    expect(pickGsiFeature("東京駅", noExact)).toBe(noExact[0]);
  });

  it("駅名でも、座標の無い一致候補は採らない", () => {
    const broken: F[] = [
      f("北海道札幌市東区", 141.363617, 43.076111),
      { properties: { title: "東京駅" } },
    ];
    expect(pickGsiFeature("東京駅", broken)).toBe(broken[0]);
  });

  it("座標が数値でない一致候補は採らない", () => {
    const broken = [
      f("北海道札幌市東区", 141.363617, 43.076111),
      {
        geometry: { coordinates: ["139.7", "35.6"] },
        properties: { title: "東京駅" },
      },
    ];
    expect(pickGsiFeature("東京駅", broken)).toBe(broken[0]);
  });

  it("配列でなければ undefined", () => {
    expect(pickGsiFeature("東京駅", null)).toBeUndefined();
  });

  it("lookupGsi は住所で先頭を採る（旧挙動のまま）", async () => {
    const address = [
      f("東京都千代田区", 139.753616, 35.69389),
      f("千代田区役所", 139.7536, 35.694),
    ];
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify(address), { status: 200 }),
    );
    const r = await lookupGsi("東京都千代田区");
    expect(r).toEqual({
      kind: "ok",
      point: { lat: 35.69389, lon: 139.753616 },
    });
  });
});
