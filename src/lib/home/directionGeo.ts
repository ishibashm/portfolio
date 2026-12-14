/**
 * ホームの「方位×地理」— 起点から見た八方位ごとに、その方向にある街と
 * 実測（借家の家賃の目安・空き家率・地図の都市の天気）を重ねる。
 *
 * - 方位の切り方は判定と同じ（真北の方位角 → `directionFromBearing` の
 *   伝統区分）。集計は既存の `housingStatsByDirection` をそのまま使う
 *   （八方位に落とす実装を新しく書かない。CLAUDE.md 3 節）
 * - 統計は同梱の写し（`src/data/housingStats.json`、e-Stat 住宅・土地統計
 *   調査）を読む。DB にも外部 API にも行かない
 * - 天気はホームが既に取得している全国 10 都市の予報を、同じ方位で分ける
 * - 吉凶とは合算しない。ここは場所と実測だけを返し、判定は呼ぶ側が日盤から
 *   別に付ける
 * - 起点ごとに覚える（起点は 10 都市か登録地なので数は限られる）
 */
import housingStats from "@/data/housingStats.json";
import { AREAS } from "@/lib/areaContent";
import {
  housingStatsByDirection,
  type HousingStatRow,
} from "@/lib/housingStatsDirections";
import type { HousingSnapshotData } from "@/lib/housingSnapshot";
import { mergeWithListed } from "@/lib/municipalityCoords";
import {
  directionFromOrigin,
  distanceFromOrigin,
} from "@/lib/todayWeather/cityDirections";
import type {
  NationalCityWeather,
  NationalWeather,
} from "@/lib/todayWeather/national";
import { arbitrageHref, type Origin } from "@/lib/todayWeather/origin";
import { PREFECTURES } from "@/lib/todayWeather/prefectures";
import type { CompassDirection } from "@/utils/directionGeo";

const snapshot = housingStats as HousingSnapshotData;

export const HOUSING_STATS_YEAR = snapshot.year;

let rowsCache: HousingStatRow[] | null = null;
function statRows(): HousingStatRow[] {
  rowsCache ??= Object.entries(snapshot.areas).map(([code, a]) => ({
    area_code: code,
    area_name: a.name,
    total_dwellings: a.totalDwellings,
    vacant_dwellings: a.vacantDwellings,
    rent_per_tatami_yen: a.rentPerTatamiYen,
    tatami_per_rental: a.tatamiPerRental,
    floor_area_per_rental: a.floorAreaPerRental,
  }));
  return rowsCache;
}

let pointsCache: ReturnType<typeof mergeWithListed> | null = null;
function allPoints() {
  pointsCache ??= mergeWithListed(AREAS);
  return pointsCache;
}

export interface DirectionPlace {
  readonly direction: CompassDirection;
  /** いちばん近い市区町村（県名を外した名前）と距離 */
  readonly nearest: { readonly name: string; readonly km: number } | null;
  /** その方位に入った市区町村の数（150km 圏） */
  readonly count: number;
  /** 借家 1 戸の月額の目安の中央値（円）。平均どうしの積なので目安 */
  readonly monthlyRent: number | null;
  /** 空き家率（0〜1） */
  readonly vacancyRate: number | null;
  /** その方位でいちばん近い、地図の 10 都市の天気 */
  readonly weather: {
    readonly city: string;
    readonly text: string;
    readonly pop?: number;
  } | null;
  /** この方位の街を探す頁 */
  readonly searchHref: string;
}

/** 「千葉県柏市」→「柏市」。県名は一覧から外す（「京都」の字で切らない）。 */
export function stripPrefName(name: string): string {
  for (const p of PREFECTURES) {
    if (name.startsWith(p.name) && name.length > p.name.length)
      return name.slice(p.name.length);
  }
  return name;
}

const placeMemo = new Map<string, Omit<DirectionPlace, "weather">[]>();

/** 住宅の統計の部分（起点だけで決まる）。起点ごとに覚える。 */
function housingPlaces(origin: Origin): Omit<DirectionPlace, "weather">[] {
  const key = `${origin.lat.toFixed(4)},${origin.lon.toFixed(4)}`;
  const hit = placeMemo.get(key);
  if (hit) return hit;
  const stats = housingStatsByDirection(
    statRows(),
    allPoints(),
    origin.lat,
    origin.lon,
    { perDirection: 1 },
  );
  const base = arbitrageHref(origin);
  const value = stats.map((s) => {
    const m = s.municipalities[0];
    return {
      direction: s.direction,
      nearest: m
        ? { name: stripPrefName(m.name), km: Math.round(m.distanceKm) }
        : null,
      count: s.count,
      monthlyRent: s.medianMonthlyRentEstimate,
      vacancyRate: s.vacancyRate,
      searchHref: `${base}&direction=${s.direction}`,
    };
  });
  if (placeMemo.size >= 64) {
    const oldest = placeMemo.keys().next();
    if (!oldest.done) placeMemo.delete(oldest.value);
  }
  placeMemo.set(key, value);
  return value;
}

function nearestCityInDirection(
  data: NationalWeather | null,
  origin: Origin,
  direction: CompassDirection,
): NationalCityWeather | null {
  const inDir = (data?.cities ?? []).filter(
    (c) => directionFromOrigin(c.prefectureCode, origin) === direction,
  );
  inDir.sort(
    (a, b) =>
      distanceFromOrigin(a.prefectureCode, origin) -
      distanceFromOrigin(b.prefectureCode, origin),
  );
  return inDir[0] ?? null;
}

/** 八方位ぶん、場所と実測を返す（順は `housingStatsByDirection` のまま）。 */
export function directionPlaces(
  origin: Origin,
  data: NationalWeather | null,
): DirectionPlace[] {
  return housingPlaces(origin).map((p) => {
    const city = nearestCityInDirection(data, origin, p.direction);
    return {
      ...p,
      weather: city
        ? {
            city: city.city,
            text: city.today.weather,
            ...(city.pop !== undefined ? { pop: city.pop } : {}),
          }
        : null,
    };
  });
}

export function __resetDirectionGeoCacheForTests(): void {
  placeMemo.clear();
}

/** 「51,402 円」→「5.1万円」 */
export function formatManYen(yen: number | null): string | null {
  if (yen === null || !Number.isFinite(yen)) return null;
  return `${(yen / 10000).toFixed(1)}万円`;
}

export function formatVacancy(rate: number | null): string | null {
  if (rate === null || !Number.isFinite(rate)) return null;
  return `${Math.round(rate * 100)}%`;
}

/** 1 方位の実測を 1 文に（判定の言葉は入れない）。 */
export function placeFacts(p: DirectionPlace, label: string): string {
  if (!p.nearest) return `${label}は150km圏の統計に市区町村がありません`;
  const stats = [
    formatManYen(p.monthlyRent) && `家賃の目安${formatManYen(p.monthlyRent)}`,
    formatVacancy(p.vacancyRate) && `空き家${formatVacancy(p.vacancyRate)}`,
  ].filter(Boolean);
  const weather = p.weather
    ? `、その方向の${p.weather.city}は${p.weather.text.replace(/\s+/g, "")}${p.weather.pop !== undefined ? `（降水${p.weather.pop}%）` : ""}`
    : "";
  return `${label}の${p.nearest.name}（${p.nearest.km}km）は${stats.length ? stats.join("・") : "統計なし"}${weather}`;
}

export interface DirectionGeoSummary {
  /** 暦の文（伝統的な見方） */
  readonly koyomi: string;
  /** 方位ごとの実測の文（暦とは別の文） */
  readonly facts: readonly string[];
  /** 最初に案内する方位（吉方位の 1 つ目。無ければ null） */
  readonly focus: CompassDirection | null;
}

/**
 * 方位 → 場所 → 実測 を短い文にする。
 * 吉凶の文と実測の文は分けて返し、点数にしない。
 */
export function summarizeDirectionGeo(input: {
  readonly places: readonly DirectionPlace[];
  readonly labels: Readonly<Record<CompassDirection, string>>;
  readonly common: readonly {
    direction: CompassDirection;
    label: string;
    reason: string;
  }[];
  /** 本命星の名前と今日の吉方位。登録が無ければ null */
  readonly personal: {
    readonly name: string;
    readonly lucky: readonly CompassDirection[];
  } | null;
}): DirectionGeoSummary {
  const byDir = new Map(input.places.map((p) => [p.direction, p]));
  const avoid = input.common.map((c) => `${c.label}（${c.reason}）`).join("・");
  if (input.personal) {
    const lucky = input.personal.lucky;
    if (lucky.length === 0) {
      return {
        koyomi: `今日、${input.personal.name}に吉方位はありません（伝統的な見方。近場が目安）。${avoid ? `全員に共通で避けたい方位は${avoid}。` : ""}`,
        facts: [],
        focus: null,
      };
    }
    const facts = lucky.slice(0, 2).flatMap((d) => {
      const p = byDir.get(d);
      return p ? [placeFacts(p, input.labels[d])] : [];
    });
    return {
      koyomi: `今日、${input.personal.name}の吉方位は${lucky.map((d) => input.labels[d]).join("・")}（伝統的な見方）。`,
      facts,
      focus: lucky[0],
    };
  }
  return {
    koyomi: `${avoid ? `今日は${avoid}が全員に共通で避けたい方位です（伝統的な見方）。` : "今日は全員に共通で避けたい方位がありません（伝統的な見方）。"}吉方位は本命星ごとに違います。`,
    facts: [],
    focus: null,
  };
}

/**
 * 狭いマス用の短い自治体名。「豊島区」→「豊島」、「島尻郡与那原町」→「与那原」、
 * 「札幌市中央区」→「中央」、「福岡市西区」→「西区」（1 字の区は方位名と紛れるので区を残す）。
 */
export function shortMunicipalityName(name: string): string {
  const s = name.replace(/^.+?郡/, "");
  const ward = s.match(/^.+?市(.+区)$/);
  if (ward) {
    // 政令市の区は「区」を外すと 1 字（西・北・南）になり、方位名と紛れる
    const w = ward[1];
    const t = w.replace(/区$/, "");
    return t.length >= 2 ? t : w;
  }
  const trimmed = s.replace(/[区市町村]$/, "");
  return trimmed.length >= 1 ? trimmed : s;
}

/** 「51,402 円」→「5.1万」（狭いマス用。単位の「円」を省く） */
export function formatManShort(yen: number | null): string | null {
  const full = formatManYen(yen);
  return full ? full.replace(/円$/, "") : null;
}

/** 北が上の 3×3 の並び（中央を除く 8 方位）。 */
export const COMPASS_ORDER: readonly CompassDirection[] = [
  "NW",
  "N",
  "NE",
  "W",
  "E",
  "SW",
  "S",
  "SE",
];

export interface CompassCell {
  readonly direction: CompassDirection;
  readonly label: string;
  /** 九星（2 字。例：六白） */
  readonly star: string;
  /** 全員に共通で避けたい理由（例：暗剣殺）。無ければ null */
  readonly avoid: string | null;
  /** 登録した本命星の吉方位か */
  readonly lucky: boolean;
  readonly place: {
    readonly short: string;
    readonly full: string;
    readonly km: number;
  } | null;
  readonly rentShort: string | null;
  readonly rentFull: string | null;
  readonly vacancy: string | null;
  readonly weather: {
    readonly city: string;
    readonly text: string;
    readonly pop?: number;
  } | null;
  readonly href: string;
}

/** 盤の 8 マス（PC とスマホで同じものを使う。判定と実測は別の項目のまま）。 */
export function compassCells(input: {
  readonly places: readonly DirectionPlace[];
  readonly labels: Readonly<Record<CompassDirection, string>>;
  readonly stars: Readonly<Record<CompassDirection, string>>;
  readonly common: readonly { direction: CompassDirection; reason: string }[];
  readonly lucky: readonly CompassDirection[];
  readonly fallbackHref: string;
}): CompassCell[] {
  const byDir = new Map(input.places.map((p) => [p.direction, p]));
  return COMPASS_ORDER.map((d) => {
    const p = byDir.get(d);
    const avoid = input.common.find((c) => c.direction === d)?.reason ?? null;
    return {
      direction: d,
      label: input.labels[d],
      star: input.stars[d],
      avoid,
      lucky: !avoid && input.lucky.includes(d),
      place: p?.nearest
        ? {
            short: shortMunicipalityName(p.nearest.name),
            full: p.nearest.name,
            km: p.nearest.km,
          }
        : null,
      rentShort: formatManShort(p?.monthlyRent ?? null),
      rentFull: formatManYen(p?.monthlyRent ?? null),
      vacancy: formatVacancy(p?.vacancyRate ?? null),
      weather: p?.weather ?? null,
      href: p?.searchHref ?? input.fallbackHref,
    };
  });
}

/** 最初に開く方位：吉方位の 1 つ目、無ければ避けたい方位以外で盤の並びの先頭。 */
export function defaultCompassSelection(
  cells: readonly CompassCell[],
): CompassDirection {
  return (
    cells.find((c) => c.lucky)?.direction ??
    cells.find((c) => !c.avoid && c.place)?.direction ??
    cells.find((c) => !c.avoid)?.direction ??
    cells[0].direction
  );
}
