/**
 * 覚えた移動予定の、その日（または期間）の方位判定。
 *
 * 吉方位取りプランナー（/houi/planner、#1920/#1922）と同じ計算関数
 * （findPurposeDaysAllDirections）と市区町村の点（findArea）を使う。
 * 記憶側は予定を覚えて判定を短く見せる役に限り、日取りの探索 UI は
 * プランナーへリンクで渡す。
 */
import { findArea } from "@/lib/areaContent";
import {
  GUIDE_PLAN_PURPOSE_LABELS,
  type GuideMemoryPlan,
  type GuidePlanPurpose,
} from "@/lib/guide/guideMemory";
import {
  plannerHref,
  plannerTierLabel,
  tripPurposeOf,
  type PlannerPurpose,
} from "@/lib/kichihouiPlanner";
import { DIRECTION_LABELS, type CompassDirection } from "@/lib/kigakuContent";
import { MUNICIPALITY_POINTS } from "@/lib/municipalityCoords";
import { searchMunicipalityAreas } from "@/lib/mcpOrigin";
import { findPurposeDaysAllDirections } from "@/utils/auspiciousDays";
import { TIER_ORDER, type DayTier } from "@/utils/dayTier";
import {
  bearingBetween,
  directionFromBearing,
  distanceKmBetween,
} from "@/utils/directionGeo";
import { DIRECTION_UNSTABLE_KM } from "@/lib/directionDistance";
import { DEFAULT_TENCHUSATSU_MODE } from "@/utils/tenchusatsuPolicy";

export type ResolvedCity = {
  code: string;
  name: string;
  lat: number;
  lon: number;
  fromAreaCatalog: boolean;
};

export function resolveCityCode(code: string): ResolvedCity | null {
  if (!/^\d{5}$/.test(code)) return null;
  const area = findArea(code);
  if (area) {
    return {
      code: area.code,
      name: area.full,
      lat: area.lat,
      lon: area.lon,
      fromAreaCatalog: true,
    };
  }
  const point = MUNICIPALITY_POINTS.find((p) => p.code === code);
  if (!point) return null;
  return {
    code: point.code,
    name: `${point.pref}${point.city}`,
    lat: point.lat,
    lon: point.lon,
    fromAreaCatalog: false,
  };
}

export function isKnownCityCode(code: string): boolean {
  return resolveCityCode(code) !== null;
}

/** 市区町村名からコードを探す。掲載カタログを優先し、無ければ代表点の名前を見る。 */
export function searchCityCodes(name: string): ResolvedCity[] {
  const q = name.trim();
  if (!q) return [];
  const fromCatalog = searchMunicipalityAreas(q).map((a) => ({
    code: a.code,
    name: a.full,
    lat: a.lat,
    lon: a.lon,
    fromAreaCatalog: true,
  }));
  if (fromCatalog.length > 0) return fromCatalog.slice(0, 12);
  const loose = q.replace(/\s+/g, "");
  const hits: ResolvedCity[] = [];
  for (const point of MUNICIPALITY_POINTS) {
    const full = `${point.pref}${point.city}`;
    if (
      point.city === q ||
      full === q ||
      point.city.includes(loose) ||
      full.includes(loose)
    ) {
      hits.push({
        code: point.code,
        name: full,
        lat: point.lat,
        lon: point.lon,
        fromAreaCatalog: false,
      });
      if (hits.length >= 12) break;
    }
  }
  return hits;
}

export function plannerPurposeForPlan(
  purpose: GuidePlanPurpose,
): PlannerPurpose {
  if (purpose === "move") return "long_stay";
  if (purpose === "travel") return "short_stay";
  return "daytrip";
}

export function plannerHrefForPlan(input: {
  plan: GuideMemoryPlan;
  star?: number;
}): string {
  const origin = input.plan.origin;
  return plannerHref({
    star: input.star,
    purpose: plannerPurposeForPlan(input.plan.purpose),
    from: origin,
  });
}

export type PlanJudgmentDay = {
  date: string;
  tier: DayTier;
  tierLabel: string;
  status: string;
  blockedByTenchusatsu: boolean;
  rokuyo?: string;
};

export type PlanJudgment =
  | { status: "need_origin" }
  | { status: "need_star" }
  | { status: "unknown_city" }
  | { status: "too_close" }
  | {
      status: "ok";
      direction: CompassDirection;
      directionLabel: string;
      destName: string;
      originName: string;
      days: PlanJudgmentDay[];
      plannerHref: string;
    };

/**
 * 出発地と行き先が分かり、本命星があるときだけ、プランナーと同じ関数で判定する。
 * 出発地が無い・本命星が無い場合は計算せず、入力やプランナーへの案内に回す。
 */
export function judgeRememberedPlan(input: {
  plan: GuideMemoryPlan;
  star?: number;
}): PlanJudgment {
  if (!input.plan.origin) {
    return { status: "need_origin" };
  }
  if (!input.star || input.star < 1 || input.star > 9) {
    return { status: "need_star" };
  }
  const origin = resolveCityCode(input.plan.origin);
  const dest = resolveCityCode(input.plan.dest);
  if (!origin || !dest) {
    return { status: "unknown_city" };
  }
  if (
    distanceKmBetween(origin.lat, origin.lon, dest.lat, dest.lon) <
    DIRECTION_UNSTABLE_KM
  ) {
    return { status: "too_close" };
  }

  const direction = directionFromBearing(
    bearingBetween(origin.lat, origin.lon, dest.lat, dest.lon),
  );
  const plannerPurpose = plannerPurposeForPlan(input.plan.purpose);
  const trip = tripPurposeOf(plannerPurpose);
  const start = new Date(`${input.plan.start}T12:00:00+09:00`);
  const end = new Date(`${input.plan.end}T12:00:00+09:00`);
  const summaries = findPurposeDaysAllDirections(
    start,
    end,
    {
      honmeiStar: input.star as 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9,
      voidZodiacs: [],
      lon: origin.lon,
      tenchusatsuMode: DEFAULT_TENCHUSATSU_MODE,
      involuntaryMove: false,
    },
    trip,
    "noBad",
  );
  const matched = summaries.find((s) => s.direction === direction);
  const rawDays = (matched?.days ?? [])
    .filter((d) => !d.blockedByTenchusatsu)
    .sort(
      (a, b) =>
        TIER_ORDER.indexOf(a.tier) - TIER_ORDER.indexOf(b.tier) ||
        a.date.localeCompare(b.date),
    );
  const days: PlanJudgmentDay[] = rawDays.slice(0, 8).map((d) => ({
    date: d.date,
    tier: d.tier,
    tierLabel: plannerTierLabel(plannerPurpose, d.tier),
    status: d.status,
    blockedByTenchusatsu: d.blockedByTenchusatsu,
    rokuyo: d.rokuyo,
  }));

  return {
    status: "ok",
    direction,
    directionLabel:
      DIRECTION_LABELS[direction] ?? matched?.directionLabel ?? direction,
    destName: dest.name,
    originName: origin.name,
    days,
    plannerHref: plannerHrefForPlan({ plan: input.plan, star: input.star }),
  };
}

export function formatPlanPeriod(plan: GuideMemoryPlan): string {
  if (plan.start === plan.end) {
    return plan.start.replaceAll("-", "/");
  }
  return `${plan.start.replaceAll("-", "/")}〜${plan.end.replaceAll("-", "/")}`;
}

export function planPurposeLabel(purpose: GuidePlanPurpose): string {
  return GUIDE_PLAN_PURPOSE_LABELS[purpose];
}
