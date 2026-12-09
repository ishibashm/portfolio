/**
 * 住所から座標を引く（国土地理院の住所検索）。**引くところだけ。**
 *
 * ## なぜ geolonia の point を使わないか
 *
 * `@geolonia/normalize-japanese-addresses` の `normalize()` は町名までは
 * 正しく分解するが、**返す `point` が町丁目ごとの座標とは限らない。**
 * 岡崎市では 706 種類の町名がすべて `level=3` と判定されながら
 * **同一の点（＝市の代表点）**を返していた。`level` を見ても防げない。
 * 巡回の実測では 157,116 件中 **72,527 件**が「50 件以上が完全に同一
 * 座標」の塊に入っていた。
 *
 * 方位は出発地からこの座標への方角で決まるので、市の中心に固まると
 * **同じ市の物件がすべて同じ方位・同じ距離**になり、判定が意味を成さない。
 * そこで座標は国土地理院を正とし、`normalize()` は住所の表記ゆれを整える
 * ためだけに使う。
 *
 * ## ここに置いてある理由
 *
 * 元は `scripts/geocodeGsi.ts` にあったが、**画面側（`/api/geocode`）は
 * この修正を受け取っておらず、geolonia の `point` を使ったままだった。**
 * 利用者が物件ページから住所を正確に写して入れても市の中心が返りうる、
 * という穴が残っていた。2 か所に書き写さず、ここ 1 つを両方から読む
 * （CLAUDE.md 3 節「同じことを 2 か所に書かない」）。
 *
 * **表に依存する処理はここに置かない。**`geocode_towns` の永続キャッシュと
 * 町丁目単位への丸めは巡回の都合なので、`scripts/geocodeGsi.ts` が持つ。
 * 画面側は**番地を落とさない**（落とすとまさに precision を捨てることになる）。
 */

export const GSI_ENDPOINT =
  "https://msearch.gsi.go.jp/address-search/AddressSearch";

export type GeoPoint = { lat: number; lon: number };
export type GeoResult =
  | { kind: "ok"; point: GeoPoint }
  | { kind: "not_found" }
  | { kind: "error" };

type GsiFeature = {
  geometry?: { coordinates?: unknown };
  properties?: { title?: unknown };
};

/** 表記ゆれ（全角など）と空白を除いて比べる。「東京 駅」「 東京駅　」を同じと見る。 */
function tidyName(s: string): string {
  return s.normalize("NFKC").replace(/\s+/g, "");
}

/** `lookupGsi` が点として読める座標か。読めない一致候補は採らず、先頭へ戻す。 */
function hasPoint(f: GsiFeature | undefined): boolean {
  const c = f?.geometry?.coordinates;
  if (!Array.isArray(c) || c.length < 2) return false;
  const [lon, lat] = c;
  return typeof lat === "number" && typeof lon === "number";
}

/**
 * 候補の中から 1 件を選ぶ。
 *
 * **国土地理院の並びは「入力に近い順」ではない。**2026-12-09 の実測で
 * `東京駅` は 53 件返り、先頭から 48 件は「北海道札幌市東区」
 * 「北海道東神楽町東」のように、入力の一部（東）しか含まない地名だった。
 * 駅そのもの（title が `東京駅`）は 49 件目から。先頭を採っていたので
 * `/api/geocode?q=東京駅` は札幌市東区（43.076, 141.364）を返していた。
 * `名古屋駅` は千葉県成田市名古屋、`大阪駅` は福島県二本松市大坂、
 * `渋谷駅` は福島県猪苗代町渋谷、`京都駅` は京都市の代表点、
 * `札幌駅` は札幌市の代表点になっていた。
 *
 * **駅名（`駅` で終わる入力）のときだけ、title が入力と完全に一致する候補を
 * 先に採る。**駅名に限るのは、`駅` の付かない地名で同じことをすると
 * かえって外れるため。`池袋` の先頭は正しい「東京都豊島区池袋」だが、
 * title が `池袋` だけの候補は横浜市中区にある。`東京`・`渋谷`・`銀座` も同じ。
 *
 * 一致する候補が無ければ、これまでどおり先頭を採る（座標の無い先頭を
 * 飛ばす点も変えない）。座標を読めない一致候補は、無いものとして先頭へ戻す。
 */
export function pickGsiFeature(
  query: string,
  features: GsiFeature[] | null | undefined,
): GsiFeature | undefined {
  if (!Array.isArray(features)) return undefined;
  const q = tidyName(query);
  if (q.length > 1 && q.endsWith("駅")) {
    const exact = features.find((f) => {
      const title = f?.properties?.title;
      return hasPoint(f) && typeof title === "string" && tidyName(title) === q;
    });
    if (exact) return exact;
  }
  return features[0];
}

/**
 * 国土地理院に 1 回だけ問い合わせる。
 *
 * **見つからない（not_found）と落ちた（error）を分ける。**呼ぶ側で
 * 「次の手を試す」か「無いと答える」かが変わるため。一緒にすると、
 * 通信が落ちただけの回まで「その住所は存在しない」と答えてしまう。
 */
export async function lookupGsi(query: string): Promise<GeoResult> {
  try {
    const res = await fetch(`${GSI_ENDPOINT}?q=${encodeURIComponent(query)}`, {
      signal: AbortSignal.timeout(15000),
      cache: "no-store",
      redirect: "error",
    });
    if (!res.ok) return { kind: "error" };
    const json = (await res.json()) as GsiFeature[];
    const top = pickGsiFeature(query, json);
    const coords = top?.geometry?.coordinates;
    if (!Array.isArray(coords) || coords.length < 2)
      return { kind: "not_found" };
    /* GeoJSON なので [経度, 緯度] の順。取り違えると海の上に出る */
    const [lon, lat] = coords;
    if (typeof lat !== "number" || typeof lon !== "number") {
      return { kind: "not_found" };
    }
    return { kind: "ok", point: { lat, lon } };
  } catch {
    return { kind: "error" };
  }
}
