import type { Tf } from "./chart/timeframe";

export const BUNSEKI_RANGE_KEYS = ["3m", "1y", "5y"] as const;
export type BunsekiRangeKey = (typeof BUNSEKI_RANGE_KEYS)[number];

export const BUNSEKI_SERIES_ORDER = [
  "usdjpy",
  "us10y",
  "jp10y",
  "wti",
  "cot-vix",
  "cot-es",
  "cot-jpy",
  "cpanxw",
  "temp",
  "precip",
  "mansion-aichi",
  "watcher-tokai",
  "cpi-car",
] as const;
export type BunsekiSeriesId = (typeof BUNSEKI_SERIES_ORDER)[number];

export const BUNSEKI_DEFAULT_RANGE: BunsekiRangeKey = "3m";
export const BUNSEKI_DEFAULT_SELECTED: readonly BunsekiSeriesId[] = [
  "usdjpy",
  "us10y",
  "jp10y",
  "cpanxw",
  "temp",
];

const VALID_RANGES = new Set<string>(BUNSEKI_RANGE_KEYS);
const VALID_SERIES = new Set<string>(BUNSEKI_SERIES_ORDER);
const VALID_TF = new Set<string>(["d", "w", "m", "y"] satisfies Tf[]);
const ALLOWED_KEYS = new Set(["range", "s", "pref", "tf", "stl"]);

function normalizeSelected(raw: string | null): BunsekiSeriesId[] {
  if (!raw) return [...BUNSEKI_DEFAULT_SELECTED];
  const requested = new Set(
    raw
      .split(",")
      .map((value) => value.trim())
      .filter((value) => VALID_SERIES.has(value)),
  );
  const ordered = BUNSEKI_SERIES_ORDER.filter((id) => requested.has(id));
  return ordered.length > 0 ? ordered : [...BUNSEKI_DEFAULT_SELECTED];
}

function sameValues(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

export function isDefaultBunsekiSelected(
  selected: readonly BunsekiSeriesId[],
): boolean {
  return sameValues(selected, BUNSEKI_DEFAULT_SELECTED);
}

function normalizedPref(raw: string | null): string | null {
  if (!raw || !/^\d{1,2}$/.test(raw.trim())) return null;
  const pref = Number(raw);
  return Number.isInteger(pref) && pref >= 1 && pref <= 47
    ? String(pref)
    : null;
}

export interface CanonicalBunsekiQuery {
  readonly search: string;
  readonly changed: boolean;
}

/**
 * /bunseki の公開URLを一意にする。重いページ処理より前の middleware からも
 * 呼べるように、外部APIや認証には依存させない。
 */
export function canonicalizeBunsekiQuery(
  input: URLSearchParams,
): CanonicalBunsekiQuery {
  const rangeValues = input.getAll("range");
  const seriesValues = input.getAll("s");
  const prefValues = input.getAll("pref");
  const tfValues = input.getAll("tf");
  const stlValues = input.getAll("stl");

  const rawRange = rangeValues[0]?.trim() ?? "";
  const range: BunsekiRangeKey = VALID_RANGES.has(rawRange)
    ? (rawRange as BunsekiRangeKey)
    : BUNSEKI_DEFAULT_RANGE;
  const selected = normalizeSelected(seriesValues[0] ?? null);
  const rawTf = tfValues[0]?.trim() ?? "";
  const tf: Tf = VALID_TF.has(rawTf) ? (rawTf as Tf) : "d";
  const pref = normalizedPref(prefValues[0] ?? null);
  const stl = stlValues[0]?.trim() === "1";

  // 月足・年足でも range は寄せない。5年に広がるのは上の主グラフ（hero）だけで、
  // 下の重ね合わせ・比較表・暦は選んだ range の期間を使うため、寄せると中身が変わる。

  const parts: string[] = [];
  if (range !== BUNSEKI_DEFAULT_RANGE) parts.push(`range=${range}`);
  if (!sameValues(selected, BUNSEKI_DEFAULT_SELECTED)) {
    parts.push(`s=${selected.join(",")}`);
  }
  if (pref !== null) parts.push(`pref=${pref}`);
  if (tf !== "d") parts.push(`tf=${tf}`);
  if (stl) parts.push("stl=1");

  const search = parts.join("&");
  const rawSearch = input.toString().replaceAll("%2C", ",");
  const hasUnknownKey = Array.from(input.keys()).some(
    (key) => !ALLOWED_KEYS.has(key),
  );
  const hasRepeatedKey = [
    rangeValues,
    seriesValues,
    prefValues,
    tfValues,
    stlValues,
  ].some((values) => values.length > 1);

  return {
    search,
    changed: hasUnknownKey || hasRepeatedKey || rawSearch !== search,
  };
}

export function buildBunsekiHref(
  state: {
    range: BunsekiRangeKey;
    selected: readonly BunsekiSeriesId[];
    pref?: number;
    tf?: Tf;
    stl?: boolean;
  },
  hash = "",
): string {
  const params = new URLSearchParams();
  params.set("range", state.range);
  params.set("s", state.selected.join(","));
  if (state.pref !== undefined) params.set("pref", String(state.pref));
  if (state.tf !== undefined) params.set("tf", state.tf);
  if (state.stl) params.set("stl", "1");
  const canonical = canonicalizeBunsekiQuery(params);
  return `/bunseki${canonical.search ? `?${canonical.search}` : ""}${hash}`;
}
