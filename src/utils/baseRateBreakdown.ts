import {
  ALL_DIRECTIONS,
  DIRECTION_LABELS,
  gradeVerdict,
  judgeDayAllDirections,
  type AuspiciousDayParams,
  type DayVerdict,
} from "@/utils/auspiciousDays";
import { forecastAnchorMs } from "@/utils/boardInstant";
import type { DayTier } from "@/utils/dayTier";
import type { EightDirection } from "@/utils/ephemerisEngine";

/** 誰にでも同じ盤の凶（生年月日に関係なく決まる）。 */
export const UNIVERSAL_BAD_CODES = [
  "NOISE_DOYOU",
  "NOISE_GOU",
  "NOISE_ANKEN",
  "NOISE_HA",
] as const;

/** 生年月日との組み合わせで決まる凶。 */
export const PERSONAL_BAD_CODES = [
  "NOISE_HONMEI",
  "NOISE_TEKI",
  "NOISE_VOID",
  "NOISE_GETSUMEI",
  "NOISE_GETSUTEKI",
  "NOISE_TENCHU",
] as const;

const UNIVERSAL_SET: ReadonlySet<string> = new Set(UNIVERSAL_BAD_CODES);
const PERSONAL_SET: ReadonlySet<string> = new Set(PERSONAL_BAD_CODES);

/**
 * 大凶（X）の理由を「誰にでも同じ」「自分だけ」「両方」「どちらでもない」に分類する。
 * `blogFearSplitClaims.test.ts` の `split()` と同じ定義。
 */
export function classifyBadVerdict(
  v: DayVerdict,
): "universal" | "personal" | "both" | "neither" {
  const layers = [v.yearLayer, v.monthLayer, v.dayLayer, v.finalStatus];
  const u = layers.some((l) => UNIVERSAL_SET.has(l));
  const pe = layers.some((l) => PERSONAL_SET.has(l)) || v.blockedByTenchusatsu;
  if (u && pe) return "both";
  if (u) return "universal";
  if (pe) return "personal";
  return "neither";
}

export interface ScannedDay {
  /** YYYY-MM-DD */
  date: string;
  /** 0=日曜 */
  weekday: number;
  tiers: Record<EightDirection, DayTier>;
  tags: string[];
  /** いずれかの方位が天中殺で塞がっているか */
  blockedByTenchusatsu: boolean;
}

export interface BaseRateBreakdown {
  days: number;
  /** days * 8 */
  cells: number;
  x: number;
  universalOnly: number;
  personalOnly: number;
  both: number;
  neither: number;
  /** 8方位すべてが X になる日数 */
  allDirectionsXDays: number;
  /** 走査初日の年盤で UNIVERSAL_BAD_CODES に入る方位の日本語ラベル */
  yearUniversalDirections: string[];
  /** 走査初日の年盤で PERSONAL_BAD_CODES に入る方位の日本語ラベル（universal と重複しない） */
  yearPersonalDirections: string[];
}

/** 割合（小数第1位まで、分母 0 のときは 0）。 */
export function shareOf(part: number, whole: number): number {
  if (whole <= 0) return 0;
  return Math.round((part / whole) * 1000) / 10;
}

/**
 * 指定日から `days` 日ぶん（1〜400 日に丸める）の 8 方位を走査し、
 * 日ごとの段階と凶（X）の内訳を返す。
 */
export function scanBaseRate(
  params: Omit<AuspiciousDayParams, "direction">,
  fromYmd: string,
  days: number,
): { days: ScannedDay[]; breakdown: BaseRateBreakdown } {
  const count = Math.min(400, Math.max(1, Math.trunc(days)));
  let cursor = new Date(
    forecastAnchorMs(new Date(`${fromYmd}T12:00:00+09:00`)),
  );

  const scannedDays: ScannedDay[] = [];
  const breakdown: BaseRateBreakdown = {
    days: count,
    cells: count * ALL_DIRECTIONS.length,
    x: 0,
    universalOnly: 0,
    personalOnly: 0,
    both: 0,
    neither: 0,
    allDirectionsXDays: 0,
    yearUniversalDirections: [],
    yearPersonalDirections: [],
  };

  for (let i = 0; i < count; i++) {
    const all = judgeDayAllDirections(cursor, params);
    const tiers = {} as Record<EightDirection, DayTier>;
    let xCountThisDay = 0;
    let blockedAny = false;

    for (const dir of ALL_DIRECTIONS) {
      const v = all[dir];
      if (i === 0) {
        if (UNIVERSAL_SET.has(v.yearLayer)) {
          breakdown.yearUniversalDirections.push(DIRECTION_LABELS[dir]);
        } else if (PERSONAL_SET.has(v.yearLayer)) {
          breakdown.yearPersonalDirections.push(DIRECTION_LABELS[dir]);
        }
      }

      if (v.blockedByTenchusatsu) blockedAny = true;

      const tier = gradeVerdict(v);
      tiers[dir] = tier;

      if (tier === "X") {
        xCountThisDay++;
        breakdown.x++;
        const kind = classifyBadVerdict(v);
        if (kind === "universal") breakdown.universalOnly++;
        else if (kind === "personal") breakdown.personalOnly++;
        else if (kind === "both") breakdown.both++;
        else breakdown.neither++;
      }
    }

    if (xCountThisDay === ALL_DIRECTIONS.length) {
      breakdown.allDirectionsXDays++;
    }

    const first = all[ALL_DIRECTIONS[0]];
    scannedDays.push({
      date: first.date,
      weekday: first.weekday,
      tiers,
      tags: first.tags,
      blockedByTenchusatsu: blockedAny,
    });

    cursor = new Date(cursor.getTime() + 86_400_000);
  }

  return { days: scannedDays, breakdown };
}
