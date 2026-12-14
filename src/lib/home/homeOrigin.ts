/**
 * ホームの起点（方位を測る出発点）を選ぶ。
 *
 * - URL の `?from=` で決める（サーバーで描くので JS も追加の取得も要らない）。
 *   既存の 10 都市（`/?from=osaka` など）と登録地（`/?from=registered`）は
 *   今までどおり。加えて 47 都道府県を県コードで選べる（`/?from=28`）。
 *   10 都市の県はその都市（`28` は無いが `27` は大阪）に寄せる
 * - 何も指定が無ければ登録地、無ければ東京（`resolveOrigin` と同じ順）
 * - 県の代表点は /bunseki と同じ `coordsOfPref`（県庁所在地の市区町村の点）。
 *   `origin.ts` はクライアントの画面からも読まれるので、市区町村の点を持つ
 *   このファイルはサーバーでだけ使う
 */
import { coordsOfPref, isValidPrefCode } from "@/lib/bunseki/region";
import {
  CITY_ORIGINS,
  cityOrigin,
  TOKYO_ORIGIN,
  type Origin,
} from "@/lib/todayWeather/origin";
import { PREFECTURES } from "@/lib/todayWeather/prefectures";

export interface OriginChoice {
  /** `?from=` に入れる値 */
  readonly value: string;
  readonly label: string;
}

export interface OriginChoiceGroup {
  readonly label: string;
  readonly choices: readonly OriginChoice[];
}

/** 県コードの起点（10 都市の県なら、その都市の起点を返す）。 */
export function prefOrigin(code: number): Origin | undefined {
  if (!isValidPrefCode(code)) return undefined;
  const city = CITY_ORIGINS.find((c) => c.code === code);
  if (city) return city;
  const pref = PREFECTURES.find((p) => p.code === code);
  if (!pref) return undefined;
  const { lat, lon } = coordsOfPref(code);
  return { lat, lon, name: pref.city, slug: String(code), code };
}

export function resolveHomeOrigin(
  from: string | undefined,
  registered: Origin | null | undefined,
): Origin {
  const city = cityOrigin(from);
  if (city) return city;
  if (from && /^\d{1,2}$/.test(from)) {
    const pref = prefOrigin(Number(from));
    if (pref) return pref;
  }
  return registered ?? TOKYO_ORIGIN;
}

/** 選択肢。主要 10 都市を先に、残りの都道府県を北から。登録地があれば先頭。 */
export function originChoiceGroups(
  registered: Origin | null | undefined,
): OriginChoiceGroup[] {
  const cityCodes = new Set(CITY_ORIGINS.map((c) => c.code));
  const groups: OriginChoiceGroup[] = [];
  if (registered)
    groups.push({
      label: "登録地",
      choices: [{ value: "registered", label: `登録地（${registered.name}）` }],
    });
  groups.push({
    label: "主要都市",
    choices: CITY_ORIGINS.map((c) => ({ value: c.slug, label: c.name })),
  });
  groups.push({
    label: "都道府県（県庁所在地）",
    choices: PREFECTURES.filter((p) => !cityCodes.has(p.code)).map((p) => ({
      value: String(p.code),
      label: `${p.name}（${p.city}）`,
    })),
  });
  return groups;
}

/** 選択肢のうち、いまの起点に当たる値。 */
export function originChoiceValue(origin: Origin): string {
  return origin.slug;
}
