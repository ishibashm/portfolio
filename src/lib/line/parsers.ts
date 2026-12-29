import { AREAS } from "@/lib/areaContent";
import { STAR_NAMES } from "@/lib/kigakuContent";
import {
  mergeWithListed,
  type MunicipalityPoint,
} from "@/lib/municipalityCoords";
import { CITY_ORIGINS } from "@/lib/todayWeather/origin";
import { honmeiForBirthYear } from "@/lib/todayWeather/birthYear";
import { PREFECTURES, type Prefecture } from "@/lib/todayWeather/prefectures";
import { getHonmeiStar, type StarFrequency } from "@/utils/ephemerisEngine";

export type OriginType = "city" | "pref" | "area";

export interface ResolvedOrigin {
  originType: OriginType;
  originCode: string;
  originLabel: string;
  originPref: number;
  originLon: number;
}

export type HonmeiParseResult =
  | {
      kind: "star";
      star: StarFrequency;
      source: "name" | "birthdate" | "postback";
    }
  | {
      kind: "year_ambiguous";
      year: number;
      beforeRisshun: StarFrequency;
      afterRisshun: StarFrequency;
    }
  | { kind: "invalid" };

export interface PostalLookupResult {
  address: string;
  lat: number | null;
  lon: number | null;
}

export type PostalLookup = (
  code7: string,
) => Promise<
  | { status: "found"; record: PostalLookupResult }
  | { status: "not_found" }
  | { status: "unavailable" }
>;

export type OriginResolveResult =
  | { kind: "resolved"; origin: ResolvedOrigin }
  | { kind: "ambiguous"; candidates: ResolvedOrigin[] }
  | { kind: "too_many"; count: number }
  | { kind: "postal_unavailable" }
  | { kind: "not_found" };

function normalizeDigitsAndSpaces(raw: string): string {
  return raw
    .normalize("NFKC")
    .replace(/[〒]/g, "")
    .replace(/[−ー―‐]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

function isValidCalendarDate(
  year: number,
  month: number,
  day: number,
): boolean {
  if (
    year < 1900 ||
    year > 2099 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  ) {
    return false;
  }
  const d = new Date(Date.UTC(year, month - 1, day));
  return (
    d.getUTCFullYear() === year &&
    d.getUTCMonth() === month - 1 &&
    d.getUTCDate() === day
  );
}

const STAR_SHORT_ALIASES: ReadonlyArray<
  readonly [StarFrequency, readonly string[]]
> = [
  [1, ["一白水星", "一白", "1白", "いっぱく"]],
  [2, ["二黒土星", "二黒", "2黒", "じこく"]],
  [3, ["三碧木星", "三碧", "3碧", "さんぺき"]],
  [4, ["四緑木星", "四緑", "4緑", "しろく"]],
  [5, ["五黄土星", "五黄", "5黄", "ごおう"]],
  [6, ["六白金星", "六白", "6白", "ろっぱく"]],
  [7, ["七赤金星", "七赤", "7赤", "しちせき"]],
  [8, ["八白土星", "八白", "8白", "はっぱく"]],
  [9, ["九紫火星", "九紫", "9紫", "きゅうし"]],
];

/**
 * 生年月日・生まれ年・九星名・postback から本命星を解釈する。
 * 返り値に生年月日文字列は含めない（呼び出し側でも保存・ログ出力しない）。
 * 暦計算は必ず日本時間正午（+09:00）を渡し、Solar.fromDate は使わない。
 */
export function parseHonmeiInput(raw: string): HonmeiParseResult {
  const normalized = normalizeDigitsAndSpaces(raw);
  if (!normalized) return { kind: "invalid" };

  // Postback: star:1 .. star:9
  const postbackMatch = /^star:([1-9])$/.exec(normalized);
  if (postbackMatch) {
    return {
      kind: "star",
      star: Number(postbackMatch[1]) as StarFrequency,
      source: "postback",
    };
  }

  // Direct star name or shorthand
  const compact = normalized.replace(/\s+/g, "");
  for (const [star, aliases] of STAR_SHORT_ALIASES) {
    if (aliases.includes(compact)) {
      return { kind: "star", star, source: "name" };
    }
  }

  // Birthdate: YYYY-MM-DD / YYYY/M/D / YYYY.M.D / YYYY年M月D日 / YYYYMMDD
  let year: number | null = null;
  let month: number | null = null;
  let day: number | null = null;

  const sepMatch = /^(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})日?$/.exec(compact);
  if (sepMatch) {
    year = Number(sepMatch[1]);
    month = Number(sepMatch[2]);
    day = Number(sepMatch[3]);
  } else {
    const compactDate = /^(\d{4})(\d{2})(\d{2})$/.exec(compact);
    if (compactDate) {
      year = Number(compactDate[1]);
      month = Number(compactDate[2]);
      day = Number(compactDate[3]);
    }
  }

  if (year !== null && month !== null && day !== null) {
    if (!isValidCalendarDate(year, month, day)) return { kind: "invalid" };
    const ymd = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    const instant = new Date(`${ymd}T12:00:00+09:00`);
    const star = getHonmeiStar(instant).classical;
    return { kind: "star", star, source: "birthdate" };
  }

  // Year only: YYYY or YYYY年（立春前後を 2 択で確認する）
  const yearOnly = /^(\d{4})年?$/.exec(compact);
  if (yearOnly) {
    const y = Number(yearOnly[1]);
    if (y < 1901 || y > 2099) return { kind: "invalid" };
    const pair = honmeiForBirthYear(y);
    return {
      kind: "year_ambiguous",
      year: y,
      beforeRisshun: pair.beforeRisshun,
      afterRisshun: pair.main,
    };
  }

  return { kind: "invalid" };
}

/**
 * 「三碧木星／渋谷区」「1985-04-12 渋谷区」のように、本命星と出発地を
 * 1 通で送られた文を分ける。途中の状態を保存しないための受け方。
 * 生年月日は本命星に直し、返り値に含めない。
 */
export function splitStarAndOrigin(
  raw: string,
): { star: StarFrequency; originText: string } | null {
  const normalized = normalizeDigitsAndSpaces(raw);
  for (const sep of normalized.matchAll(/[\s/、,]+/g)) {
    const originText = normalized.slice(sep.index + sep[0].length).trim();
    if (!originText) continue;
    const parsed = parseHonmeiInput(normalized.slice(0, sep.index));
    if (parsed.kind === "star") return { star: parsed.star, originText };
  }
  return null;
}

export function starDisplayName(star: number): string {
  return STAR_NAMES[star] ?? `${star}星`;
}

// ==========================================
// Origin resolver (10 cities, 47 prefectures, municipalities, 7-digit postal code)
// ==========================================

let allMunicipalitiesCache: MunicipalityPoint[] | null = null;
function allMunicipalities(): MunicipalityPoint[] {
  allMunicipalitiesCache ??= mergeWithListed(AREAS);
  return allMunicipalitiesCache;
}

const prefByCode = new Map<number, Prefecture>(
  PREFECTURES.map((p) => [p.code, p]),
);

function prefLon(pref: Prefecture): number {
  const city = CITY_ORIGINS.find((c) => c.code === pref.code);
  if (city) return roundLon(city.lon);
  const all = allMunicipalities();
  const capital =
    all.find((m) => m.pref === pref.name && m.city.startsWith(pref.city)) ??
    all.find((m) => m.pref === pref.name);
  return roundLon(capital?.lon ?? 139.6917);
}

function roundLon(lon: number): number {
  return Math.round(lon * 10000) / 10000;
}

function toCityOrigin(city: (typeof CITY_ORIGINS)[number]): ResolvedOrigin {
  return {
    originType: "city",
    originCode: city.slug,
    originLabel: city.name,
    originPref: city.code ?? 13,
    originLon: roundLon(city.lon),
  };
}

function toPrefOrigin(pref: Prefecture): ResolvedOrigin {
  return {
    originType: "pref",
    originCode: String(pref.code).padStart(2, "0"),
    originLabel: pref.name,
    originPref: pref.code,
    originLon: prefLon(pref),
  };
}

function toAreaOrigin(point: MunicipalityPoint): ResolvedOrigin {
  const prefNum = Number(point.code.slice(0, 2));
  const label = `${point.pref}${point.city}`.slice(0, 32);
  return {
    originType: "area",
    originCode: point.code,
    originLabel: label,
    originPref: prefNum >= 1 && prefNum <= 47 ? prefNum : 13,
    originLon: roundLon(point.lon),
  };
}

function stripPrefSuffix(name: string): string {
  if (name === "北海道") return "北海道";
  return name.replace(/[都府県]$/, "");
}

function findPrefecture(input: string): Prefecture | undefined {
  return PREFECTURES.find(
    (p) => p.name === input || stripPrefSuffix(p.name) === input,
  );
}

/**
 * 政令指定都市の区一覧（例: 横浜市鶴見区..泉区）が同一都道府県・同一市名で
 * まとまる場合は 1 つの代表点（区の平均経度・先頭コード）へ統合する。
 */
function collapseDesignatedCity(
  matches: MunicipalityPoint[],
  cityName: string,
): ResolvedOrigin | null {
  if (matches.length < 2) return null;
  if (!cityName.endsWith("市")) return null;
  const firstPref = matches[0].pref;
  if (
    !matches.every((m) => m.pref === firstPref && m.city.startsWith(cityName))
  ) {
    return null;
  }
  const avgLon = matches.reduce((sum, m) => sum + m.lon, 0) / matches.length;
  const prefNum = Number(matches[0].code.slice(0, 2));
  return {
    originType: "area",
    originCode: `${matches[0].code.slice(0, 3)}00`,
    originLabel: `${firstPref}${cityName}`.slice(0, 32),
    originPref: prefNum >= 1 && prefNum <= 47 ? prefNum : 13,
    originLon: roundLon(avgLon),
  };
}

function resolveMunicipalityText(compact: string): OriginResolveResult {
  const all = allMunicipalities();

  // 1) Exact match on "都道府県 + 市区町村"
  const exactFull = all.filter((m) => `${m.pref}${m.city}` === compact);
  if (exactFull.length === 1) {
    return { kind: "resolved", origin: toAreaOrigin(exactFull[0]) };
  }

  // 2) Prefix match when user typed "都道府県 + 政令指定都市名" (e.g. 神奈川県横浜市)
  const prefMatch = PREFECTURES.find((p) => compact.startsWith(p.name));
  if (prefMatch) {
    const rest = compact.slice(prefMatch.name.length);
    if (rest.length >= 2) {
      const inPrefExact = all.filter(
        (m) => m.pref === prefMatch.name && m.city === rest,
      );
      if (inPrefExact.length === 1) {
        return { kind: "resolved", origin: toAreaOrigin(inPrefExact[0]) };
      }
      const inPrefPrefix = all.filter(
        (m) => m.pref === prefMatch.name && m.city.startsWith(rest),
      );
      if (inPrefPrefix.length === 1) {
        return { kind: "resolved", origin: toAreaOrigin(inPrefPrefix[0]) };
      }
      const collapsed = collapseDesignatedCity(inPrefPrefix, rest);
      if (collapsed) {
        return { kind: "resolved", origin: collapsed };
      }
      if (inPrefPrefix.length > 1 && inPrefPrefix.length <= 8) {
        return {
          kind: "ambiguous",
          candidates: inPrefPrefix.map(toAreaOrigin),
        };
      }
      if (inPrefPrefix.length > 8) {
        return { kind: "too_many", count: inPrefPrefix.length };
      }
    }
  }

  // 3) Exact match on municipality name alone (e.g. 府中市, 渋谷区, 名古屋市中区)
  const exactCity = all.filter(
    (m) => m.city === compact || m.city.endsWith(`郡${compact}`),
  );
  if (exactCity.length === 1) {
    return { kind: "resolved", origin: toAreaOrigin(exactCity[0]) };
  }
  if (exactCity.length > 1 && exactCity.length <= 8) {
    return { kind: "ambiguous", candidates: exactCity.map(toAreaOrigin) };
  }
  if (exactCity.length > 8) {
    return { kind: "too_many", count: exactCity.length };
  }

  // 4) Designated city name alone (e.g. 横浜市, 神戸市, 名古屋市)
  if (compact.endsWith("市") && compact.length >= 3) {
    const prefixCity = all.filter((m) => m.city.startsWith(compact));
    const collapsed = collapseDesignatedCity(prefixCity, compact);
    if (collapsed) {
      return { kind: "resolved", origin: collapsed };
    }
  }

  // 5) Partial match only when reasonably specific (>= 2 chars)
  if (compact.length >= 2) {
    const partial = all.filter(
      (m) =>
        m.city.startsWith(compact) || `${m.pref}${m.city}`.startsWith(compact),
    );
    if (partial.length === 1) {
      return { kind: "resolved", origin: toAreaOrigin(partial[0]) };
    }
    if (partial.length > 1 && partial.length <= 8) {
      return { kind: "ambiguous", candidates: partial.map(toAreaOrigin) };
    }
    if (partial.length > 8) {
      return { kind: "too_many", count: partial.length };
    }
  }

  return { kind: "not_found" };
}

/**
 * 郵便番号レコードの住所文字列から市区町村（または都道府県）の代表点へ丸める。
 * 町域・番地・郵便番号そのものは一切保持しない。
 */
function resolveAddressToCoarseOrigin(address: string): ResolvedOrigin | null {
  const clean = normalizeDigitsAndSpaces(address).replace(/\s+/g, "");
  const pref = PREFECTURES.find((p) => clean.startsWith(p.name));
  if (!pref) return null;
  const rest = clean.slice(pref.name.length);
  const all = allMunicipalities().filter((m) => m.pref === pref.name);
  // Longest city name prefix wins (handles 横浜市港北区 before 横浜市, 安芸郡府中町, etc.)
  const matched = all
    .filter((m) => rest.startsWith(m.city))
    .sort((a, b) => b.city.length - a.city.length)[0];
  if (matched) {
    return toAreaOrigin(matched);
  }
  return toPrefOrigin(pref);
}

/**
 * 出発地テキストまたは postback を代表点へ解決する。
 * 対応: postback コード / 7桁郵便番号 / 代表10都市 / 47都道府県 / 全国市区町村。
 * 郵便番号・詳細住所文字列は返り値に残さない。
 */
export async function resolveOriginInput(
  raw: string,
  postalLookup?: PostalLookup,
): Promise<OriginResolveResult> {
  const normalized = normalizeDigitsAndSpaces(raw);
  if (!normalized) return { kind: "not_found" };

  // 1) Postback direct format: origin:city:<slug> | origin:pref:<code> | origin:area:<jis5>
  const postback = /^origin:(city|pref|area):([a-z0-9]+)$/i.exec(normalized);
  if (postback) {
    const [, type, code] = postback;
    if (type === "city") {
      const city = CITY_ORIGINS.find((c) => c.slug === code.toLowerCase());
      return city
        ? { kind: "resolved", origin: toCityOrigin(city) }
        : { kind: "not_found" };
    }
    if (type === "pref") {
      const pref = prefByCode.get(Number(code));
      return pref
        ? { kind: "resolved", origin: toPrefOrigin(pref) }
        : { kind: "not_found" };
    }
    if (type === "area") {
      const area = allMunicipalities().find((m) => m.code === code);
      if (area) return { kind: "resolved", origin: toAreaOrigin(area) };
      // Support collapsed designated city codes (e.g. 14100 -> prefix 141)
      if (/^\d{3}00$/.test(code)) {
        const prefix = code.slice(0, 3);
        const wards = allMunicipalities().filter((m) =>
          m.code.startsWith(prefix),
        );
        if (wards.length > 0) {
          const cityMatch = /^(.+?市)/.exec(wards[0].city);
          if (cityMatch) {
            const collapsed = collapseDesignatedCity(wards, cityMatch[1]);
            if (collapsed) return { kind: "resolved", origin: collapsed };
          }
        }
      }
      return { kind: "not_found" };
    }
  }

  const compact = normalized.replace(/\s+/g, "");

  // 2) 7-digit postal code (123-4567 or 1234567)
  const postalMatch = /^(\d{3})-?(\d{4})$/.exec(compact);
  if (postalMatch) {
    if (!postalLookup) return { kind: "postal_unavailable" };
    const code7 = `${postalMatch[1]}${postalMatch[2]}`;
    const res = await postalLookup(code7);
    if (res.status === "unavailable") return { kind: "postal_unavailable" };
    if (res.status === "not_found") return { kind: "not_found" };
    const coarse = resolveAddressToCoarseOrigin(res.record.address);
    return coarse
      ? { kind: "resolved", origin: coarse }
      : { kind: "not_found" };
  }

  // 3) 10 major cities (exact name or slug)
  const cityHit = CITY_ORIGINS.find(
    (c) => c.name === compact || c.slug === compact.toLowerCase(),
  );
  if (cityHit) {
    return { kind: "resolved", origin: toCityOrigin(cityHit) };
  }

  // 4) 47 prefectures
  const prefHit = findPrefecture(compact);
  if (prefHit) {
    return { kind: "resolved", origin: toPrefOrigin(prefHit) };
  }

  // 5) Nationwide municipalities (AREAS + MUNICIPALITY_POINTS)
  return resolveMunicipalityText(compact);
}
