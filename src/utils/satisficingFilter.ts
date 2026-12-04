import { LUCKY_TAGS, type WeekdayFilter } from "@/utils/auspiciousDayFilter";
import { TIER_ORDER, type DayTier } from "@/utils/dayTier";
import {
  COMPASS_DIRECTIONS,
  type CompassDirection,
} from "@/utils/directionGeo";

export type Aspiration = "C" | "B" | "S";

export interface RealConstraints {
  /** YYYY-MM-DD（当日を含む） */
  deadline?: string;
  weekday: WeekdayFilter;
  direction: CompassDirection | "all";
  hideBlocked: boolean;
}

export interface SatisficingDay {
  date: string;
  weekday: number;
  tiers: Record<CompassDirection, DayTier>;
  tags: string[];
  blockedByTenchusatsu: boolean;
}

export interface FunnelStep {
  key: "all" | "real" | "C" | "B" | "S" | "lucky";
  label: string;
  count: number;
}

export interface Candidate {
  date: string;
  weekday: number;
  directions: { direction: CompassDirection; tier: DayTier }[];
  lucky: string[];
}

const LUCKY_SET: ReadonlySet<string> = new Set(LUCKY_TAGS);

export function meetsLevel(tier: DayTier, level: Aspiration): boolean {
  if (level === "S") return tier === "S";
  if (level === "B") return tier === "S" || tier === "A" || tier === "B";
  return tier === "S" || tier === "A" || tier === "B" || tier === "C";
}

function isWeekend(weekday: number): boolean {
  return weekday === 0 || weekday === 6;
}

function matchesRealConstraints(
  d: SatisficingDay,
  c: RealConstraints,
): boolean {
  if (c.deadline && d.date > c.deadline) return false;
  if (c.weekday === "weekend" && !isWeekend(d.weekday)) return false;
  if (c.weekday === "weekday" && isWeekend(d.weekday)) return false;
  if (c.hideBlocked && d.blockedByTenchusatsu) return false;
  return true;
}

function targetDirections(c: RealConstraints): readonly CompassDirection[] {
  return c.direction === "all" ? COMPASS_DIRECTIONS : [c.direction];
}

function dayMeetsLevel(
  d: SatisficingDay,
  c: RealConstraints,
  level: Aspiration,
): boolean {
  return targetDirections(c).some((dir) => meetsLevel(d.tiers[dir], level));
}

function hasLuckyTag(d: SatisficingDay): boolean {
  return d.tags.some((t) => LUCKY_SET.has(t));
}

export function satisficingFunnel(
  days: SatisficingDay[],
  c: RealConstraints,
): FunnelStep[] {
  const realDays = days.filter((d) => matchesRealConstraints(d, c));
  const cDays = realDays.filter((d) => dayMeetsLevel(d, c, "C"));
  const bDays = cDays.filter((d) => dayMeetsLevel(d, c, "B"));
  const sDays = bDays.filter((d) => dayMeetsLevel(d, c, "S"));
  const luckyDays = sDays.filter((d) => hasLuckyTag(d));

  return [
    { key: "all", label: "走査した日", count: days.length },
    {
      key: "real",
      label: "期限・曜日・方位・天中殺の都合に合う日",
      count: realDays.length,
    },
    { key: "C", label: "凶が入らない日（C以上）", count: cDays.length },
    { key: "B", label: "吉が1盤以上（B以上）", count: bDays.length },
    { key: "S", label: "三盤吉（S）だけ", count: sDays.length },
    {
      key: "lucky",
      label: "さらに縁起日（天赦日・一粒万倍日・大安）を重ねる",
      count: luckyDays.length,
    },
  ];
}

export function pickCandidates(
  days: SatisficingDay[],
  c: RealConstraints,
  level: Aspiration,
  luckyToo: boolean,
  k = 5,
): { candidates: Candidate[]; total: number } {
  const dirs = targetDirections(c);
  const matching = days.filter((d) => {
    if (!matchesRealConstraints(d, c)) return false;
    if (!dayMeetsLevel(d, c, level)) return false;
    if (luckyToo && !hasLuckyTag(d)) return false;
    return true;
  });

  const candidates: Candidate[] = matching.slice(0, k).map((d) => {
    const directions = dirs
      .filter((dir) => meetsLevel(d.tiers[dir], level))
      .map((dir) => ({ direction: dir, tier: d.tiers[dir] }))
      .sort((a, b) => {
        const tierDiff =
          TIER_ORDER.indexOf(a.tier) - TIER_ORDER.indexOf(b.tier);
        if (tierDiff !== 0) return tierDiff;
        return (
          COMPASS_DIRECTIONS.indexOf(a.direction) -
          COMPASS_DIRECTIONS.indexOf(b.direction)
        );
      });
    const lucky = d.tags.filter((t) => LUCKY_SET.has(t));
    return {
      date: d.date,
      weekday: d.weekday,
      directions,
      lucky,
    };
  });

  return { candidates, total: matching.length };
}

/**
 * 選んだ条件で候補が 0 日のとき、候補が残る一番厳しい水準を返す。
 *
 * `total` は pickCandidates の total（縁起日を重ねたときはその条件込み）。
 * 縁起日を重ねていた場合も、返す水準の件数は縁起日なしで数える
 * （画面側で「縁起日の条件も外す」と添える）。
 */
export function relaxHint(
  funnel: FunnelStep[],
  level: Aspiration,
  total: number,
): Aspiration | null {
  if (total > 0) return null;
  const countOf = (key: FunnelStep["key"]) =>
    funnel.find((s) => s.key === key)?.count ?? 0;
  const order: Aspiration[] = ["S", "B", "C"];
  // 同じ水準でも、縁起日を外せば残る場合がある
  for (const lv of order.slice(order.indexOf(level))) {
    if (countOf(lv) >= 1) return lv;
  }
  return null;
}
