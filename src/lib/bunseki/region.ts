import { MUNICIPALITY_POINTS } from "@/lib/municipalityCoords";
import { nearestMunicipality } from "@/lib/nearestMunicipality";
import { PREFECTURES, type Prefecture } from "@/lib/todayWeather/prefectures";

export const DEFAULT_PREF_CODE = 13;

export type RegionSource = "registered" | "query" | "default";

export interface ResolvedRegion {
  readonly prefCode: number;
  readonly prefName: string;
  readonly city: string;
  readonly source: RegionSource;
}

const PREF_BY_CODE = new Map<number, Prefecture>(
  PREFECTURES.map((p) => [p.code, p]),
);

const PREF_CODE_BY_NAME = new Map<string, number>(
  PREFECTURES.map((p) => [p.name, p.code]),
);

const DEFAULT_COORDS = { lat: 35.6895, lon: 139.6917 } as const;

const PREF_COORDS_BY_CODE = new Map<number, { lat: number; lon: number }>();
for (const pref of PREFECTURES) {
  const byCity = MUNICIPALITY_POINTS.find(
    (m) => m.pref === pref.name && m.city.startsWith(pref.city),
  );
  const fallback =
    byCity ?? MUNICIPALITY_POINTS.find((m) => m.pref === pref.name);
  if (fallback) {
    PREF_COORDS_BY_CODE.set(pref.code, {
      lat: fallback.lat,
      lon: fallback.lon,
    });
  }
}

/**
 * 都道府県コードから代表地点（県庁所在地など）の緯度・経度を返す。
 * 未登録コードの場合は東京へフォールバックする。
 */
export function coordsOfPref(prefCode: number): { lat: number; lon: number } {
  return (
    PREF_COORDS_BY_CODE.get(prefCode) ??
    PREF_COORDS_BY_CODE.get(DEFAULT_PREF_CODE) ??
    DEFAULT_COORDS
  );
}

export function isValidPrefCode(code: unknown): code is number {
  return (
    typeof code === "number" &&
    Number.isInteger(code) &&
    code >= 1 &&
    code <= 47
  );
}

/**
 * クエリパラメータ `?pref=` を 1〜47 の都道府県コードに変換する。
 * "13", "01", "1" を許可し、範囲外・非整数・配列・未指定は null を返す。
 */
export function parsePrefParam(
  raw: string | string[] | undefined,
): number | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!/^\d{1,2}$/.test(trimmed)) return null;
  const n = Number(trimmed);
  return isValidPrefCode(n) ? n : null;
}

/**
 * 優先順位:
 * 1. registeredPrefCode（1〜47で有効なら）
 * 2. queryPref（1〜47で有効なら）
 * 3. DEFAULT_PREF_CODE（東京 = 13）
 */
export function resolveRegion(input: {
  registeredPrefCode?: number | null;
  queryPref?: string | string[] | undefined;
}): ResolvedRegion {
  let prefCode = DEFAULT_PREF_CODE;
  let source: RegionSource = "default";

  if (isValidPrefCode(input.registeredPrefCode)) {
    prefCode = input.registeredPrefCode;
    source = "registered";
  } else {
    const parsedQuery = parsePrefParam(input.queryPref);
    if (parsedQuery !== null) {
      prefCode = parsedQuery;
      source = "query";
    }
  }

  const pref =
    PREF_BY_CODE.get(prefCode) ?? PREF_BY_CODE.get(DEFAULT_PREF_CODE)!;
  return {
    prefCode: pref.code,
    prefName: pref.name,
    city: pref.city,
    source,
  };
}

/**
 * 緯度経度から最寄りの市区町村を引き、対応する都道府県コード（1〜47）を返す。
 * 海上・国外などで引けない場合は null。
 */
export function prefCodeFromLatLon(lat: number, lon: number): number | null {
  const nearest = nearestMunicipality(lat, lon, MUNICIPALITY_POINTS);
  if (!nearest) return null;
  return PREF_CODE_BY_NAME.get(nearest.pref) ?? null;
}

export type WatcherRegionKey =
  | "hokkaido"
  | "tohoku"
  | "kitakanto"
  | "minamikanto"
  | "koshinetsu"
  | "tokai"
  | "hokuriku"
  | "kinki"
  | "chugoku"
  | "shikoku"
  | "kyushu"
  | "okinawa";

export interface WatcherRegionDef {
  readonly key: WatcherRegionKey;
  readonly label: string;
  readonly prefCodes: readonly number[];
}

/**
 * 内閣府「景気ウォッチャー調査」の12地域区分。
 * 実ファイル watcher5.xlsx のヘッダー行（全国・北海道・東北・北関東・南関東・甲信越・東海・北陸・近畿・中国・四国・九州・沖縄）に対応。
 */
export const WATCHER_REGIONS: readonly WatcherRegionDef[] = [
  { key: "hokkaido", label: "北海道", prefCodes: [1] },
  { key: "tohoku", label: "東北", prefCodes: [2, 3, 4, 5, 6, 7] },
  { key: "kitakanto", label: "北関東", prefCodes: [8, 9, 10] },
  { key: "minamikanto", label: "南関東", prefCodes: [11, 12, 13, 14] },
  { key: "koshinetsu", label: "甲信越", prefCodes: [15, 19, 20] },
  { key: "tokai", label: "東海", prefCodes: [21, 22, 23, 24] },
  { key: "hokuriku", label: "北陸", prefCodes: [16, 17, 18] },
  { key: "kinki", label: "近畿", prefCodes: [25, 26, 27, 28, 29, 30] },
  { key: "chugoku", label: "中国", prefCodes: [31, 32, 33, 34, 35] },
  { key: "shikoku", label: "四国", prefCodes: [36, 37, 38, 39] },
  { key: "kyushu", label: "九州", prefCodes: [40, 41, 42, 43, 44, 45, 46] },
  { key: "okinawa", label: "沖縄", prefCodes: [47] },
];

const WATCHER_REGION_BY_PREF = new Map<number, WatcherRegionDef>();
for (const r of WATCHER_REGIONS) {
  for (const code of r.prefCodes) {
    WATCHER_REGION_BY_PREF.set(code, r);
  }
}

export function watcherRegionOfPref(code: number): WatcherRegionDef {
  return (
    WATCHER_REGION_BY_PREF.get(code) ??
    WATCHER_REGION_BY_PREF.get(DEFAULT_PREF_CODE)!
  );
}

export type HousingScopeKind = "pref" | "region" | "national";

export interface HousingScopeSpec {
  readonly scope: HousingScopeKind;
  readonly label: string;
}

/**
 * 国土交通省「不動産価格指数（住宅）」の都道府県別対応表。
 * 都道府県単位は東京都・愛知県・大阪府の3つ、それ以外は圏域または地方ブロックに対応。
 */
export const HOUSING_SCOPE_OF_PREF: Readonly<Record<number, HousingScopeSpec>> =
  {
    1: { scope: "region", label: "北海道地方" },
    2: { scope: "region", label: "東北地方" },
    3: { scope: "region", label: "東北地方" },
    4: { scope: "region", label: "東北地方" },
    5: { scope: "region", label: "東北地方" },
    6: { scope: "region", label: "東北地方" },
    7: { scope: "region", label: "東北地方" },
    8: { scope: "region", label: "関東地方" },
    9: { scope: "region", label: "関東地方" },
    10: { scope: "region", label: "関東地方" },
    11: { scope: "region", label: "南関東圏" },
    12: { scope: "region", label: "南関東圏" },
    13: { scope: "pref", label: "東京都" },
    14: { scope: "region", label: "南関東圏" },
    15: { scope: "region", label: "北陸地方" },
    16: { scope: "region", label: "北陸地方" },
    17: { scope: "region", label: "北陸地方" },
    18: { scope: "region", label: "北陸地方" },
    19: { scope: "region", label: "中部地方" },
    20: { scope: "region", label: "中部地方" },
    21: { scope: "region", label: "中部地方" },
    22: { scope: "region", label: "中部地方" },
    23: { scope: "pref", label: "愛知県" },
    24: { scope: "region", label: "中部地方" },
    25: { scope: "region", label: "近畿地方" },
    26: { scope: "region", label: "近畿地方" },
    27: { scope: "pref", label: "大阪府" },
    28: { scope: "region", label: "近畿地方" },
    29: { scope: "region", label: "近畿地方" },
    30: { scope: "region", label: "近畿地方" },
    31: { scope: "region", label: "中国地方" },
    32: { scope: "region", label: "中国地方" },
    33: { scope: "region", label: "中国地方" },
    34: { scope: "region", label: "中国地方" },
    35: { scope: "region", label: "中国地方" },
    36: { scope: "region", label: "四国地方" },
    37: { scope: "region", label: "四国地方" },
    38: { scope: "region", label: "四国地方" },
    39: { scope: "region", label: "四国地方" },
    40: { scope: "region", label: "九州・沖縄地方" },
    41: { scope: "region", label: "九州・沖縄地方" },
    42: { scope: "region", label: "九州・沖縄地方" },
    43: { scope: "region", label: "九州・沖縄地方" },
    44: { scope: "region", label: "九州・沖縄地方" },
    45: { scope: "region", label: "九州・沖縄地方" },
    46: { scope: "region", label: "九州・沖縄地方" },
    47: { scope: "region", label: "九州・沖縄地方" },
  };

export interface EtrnStation {
  readonly prec: number;
  readonly block: number;
  readonly station: string;
}

/**
 * 気象庁「過去の気象データ検索」の都道府県別代表地点（47県すべてライブページで見出し確認済み）。
 */
export const ETRN_STATION_OF_PREF: Readonly<Record<number, EtrnStation>> = {
  1: { prec: 14, block: 47412, station: "札幌" },
  2: { prec: 31, block: 47575, station: "青森" },
  3: { prec: 33, block: 47584, station: "盛岡" },
  4: { prec: 34, block: 47590, station: "仙台" },
  5: { prec: 32, block: 47582, station: "秋田" },
  6: { prec: 35, block: 47588, station: "山形" },
  7: { prec: 36, block: 47595, station: "福島" },
  8: { prec: 40, block: 47629, station: "水戸" },
  9: { prec: 41, block: 47615, station: "宇都宮" },
  10: { prec: 42, block: 47624, station: "前橋" },
  11: { prec: 43, block: 47626, station: "熊谷" },
  12: { prec: 45, block: 47682, station: "千葉" },
  13: { prec: 44, block: 47662, station: "東京" },
  14: { prec: 46, block: 47670, station: "横浜" },
  15: { prec: 54, block: 47604, station: "新潟" },
  16: { prec: 55, block: 47607, station: "富山" },
  17: { prec: 56, block: 47605, station: "金沢" },
  18: { prec: 57, block: 47616, station: "福井" },
  19: { prec: 49, block: 47638, station: "甲府" },
  20: { prec: 48, block: 47610, station: "長野" },
  21: { prec: 52, block: 47632, station: "岐阜" },
  22: { prec: 50, block: 47656, station: "静岡" },
  23: { prec: 51, block: 47636, station: "名古屋" },
  24: { prec: 53, block: 47651, station: "津" },
  25: { prec: 60, block: 47761, station: "彦根" },
  26: { prec: 61, block: 47759, station: "京都" },
  27: { prec: 62, block: 47772, station: "大阪" },
  28: { prec: 63, block: 47770, station: "神戸" },
  29: { prec: 64, block: 47780, station: "奈良" },
  30: { prec: 65, block: 47777, station: "和歌山" },
  31: { prec: 69, block: 47746, station: "鳥取" },
  32: { prec: 68, block: 47741, station: "松江" },
  33: { prec: 66, block: 47768, station: "岡山" },
  34: { prec: 67, block: 47765, station: "広島" },
  35: { prec: 81, block: 47784, station: "山口" },
  36: { prec: 71, block: 47895, station: "徳島" },
  37: { prec: 72, block: 47891, station: "高松" },
  38: { prec: 73, block: 47887, station: "松山" },
  39: { prec: 74, block: 47893, station: "高知" },
  40: { prec: 82, block: 47807, station: "福岡" },
  41: { prec: 85, block: 47813, station: "佐賀" },
  42: { prec: 84, block: 47817, station: "長崎" },
  43: { prec: 86, block: 47819, station: "熊本" },
  44: { prec: 83, block: 47815, station: "大分" },
  45: { prec: 87, block: 47830, station: "宮崎" },
  46: { prec: 88, block: 47827, station: "鹿児島" },
  47: { prec: 91, block: 47936, station: "那覇" },
};
