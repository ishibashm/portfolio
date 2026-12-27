import { CITY_ORIGINS } from "@/lib/todayWeather/origin";

const VALID_PURPOSES = new Set(["daytrip", "short_stay", "long_stay"]);
const VALID_WEEKS = new Set(["4", "8", "12"]);
const VALID_MONTHS = new Set(["3", "6", "12"]);
const ALLOWED_KEYS = new Set(["star", "purpose", "weeks", "months", "from"]);

/** JIS X 0402 の都道府県コード 01〜47 で始まる 5 桁自治体コード。 */
const VALID_AREA_CODE = /^(?:0[1-9]|[1-3]\d|4[0-7])\d{3}$/;

function normalizeFrom(raw: string | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const city = CITY_ORIGINS.find(
    (c) => c.slug === trimmed || c.name === trimmed,
  );
  if (city) return city.slug;
  if (VALID_AREA_CODE.test(trimmed)) return trimmed;
  return null;
}

export interface CanonicalPlannerQuery {
  readonly search: string;
  readonly changed: boolean;
}

/**
 * /houi/planner のクエリを一意の形へ寄せる。
 *
 * middleware から重い描画より前に呼べるよう、DB・認証・自治体データ本体へは
 * 依存させない（CITY_ORIGINS と 5 桁 JIS コード形式だけで検証する）。
 *
 * 正規の共有 URL（`star=3&purpose=daytrip&weeks=8&from=tokyo` や
 * `star=6&purpose=long_stay&months=6&from=22138`、`from=13101` など）は
 * そのまま 200 で通し、壊れた値・知らないキー・重複キー・用事と噛み合わない
 * 期間（long_stay に weeks 等）・順不同のキーだけを 301 で正規化する。
 */
export function canonicalizePlannerQuery(
  input: URLSearchParams,
): CanonicalPlannerQuery {
  const starValues = input.getAll("star");
  const purposeValues = input.getAll("purpose");
  const weeksValues = input.getAll("weeks");
  const monthsValues = input.getAll("months");
  const fromValues = input.getAll("from");

  const rawStar = starValues[0]?.trim() ?? "";
  const star = /^[1-9]$/.test(rawStar) ? rawStar : null;

  const rawPurpose = purposeValues[0]?.trim() ?? "";
  const purpose = VALID_PURPOSES.has(rawPurpose) ? rawPurpose : null;
  const effectivePurpose = purpose ?? "daytrip";

  const rawWeeks = weeksValues[0]?.trim() ?? "";
  const weeks =
    effectivePurpose !== "long_stay" && VALID_WEEKS.has(rawWeeks)
      ? rawWeeks
      : null;

  const rawMonths = monthsValues[0]?.trim() ?? "";
  const months =
    effectivePurpose === "long_stay" && VALID_MONTHS.has(rawMonths)
      ? rawMonths
      : null;

  const from = normalizeFrom(fromValues[0]);

  const sp = new URLSearchParams();
  if (star) sp.set("star", star);
  if (purpose) sp.set("purpose", purpose);
  if (weeks) sp.set("weeks", weeks);
  if (months) sp.set("months", months);
  if (from) sp.set("from", from);

  const search = sp.toString();
  const rawSearch = input.toString();
  const hasUnknownKey = Array.from(input.keys()).some(
    (key) => !ALLOWED_KEYS.has(key),
  );
  const hasRepeatedKey = [
    starValues,
    purposeValues,
    weeksValues,
    monthsValues,
    fromValues,
  ].some((values) => values.length > 1);

  return {
    search,
    changed: hasUnknownKey || hasRepeatedKey || rawSearch !== search,
  };
}
