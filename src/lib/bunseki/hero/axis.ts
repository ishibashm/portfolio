import { addDays, diffDays } from "../anomalyRules";
import { addBars, type Tf } from "../chart/timeframe";
import { RANGES, type RangeKey } from "../timeline";

export type HeroRangeKey = RangeKey;

export const HERO_FUTURE_DAYS: Readonly<Record<HeroRangeKey, number>> = {
  "3m": 45,
  "1y": 60,
  "5y": 60,
};

/** 週足表示の未来側の目安日数（8週=56日を収める約60日）。 */
export const HERO_WEEKLY_FUTURE_DAYS = 60;

/** 今日の縦線を左から固定比率（72%）に置き、過去 [0, 0.72]・未来 [0.72, 1] を区分線形で割り当てる。 */
export const HERO_TODAY_FRAC = 0.72;

export interface BuildAxisInput {
  readonly todayJst: string;
  readonly range: HeroRangeKey;
  readonly tf?: Tf;
}

export interface HeroAxis {
  /** 自動拡張後の実効表示期間（月足・年足は最低 5y） */
  readonly range: HeroRangeKey;
  /** クエリで選ばれた期間（期間リンクの選択表示用） */
  readonly selectedRange: HeroRangeKey;
  readonly tf: Tf;
  readonly from: string;
  readonly today: string;
  readonly to: string;
  readonly pastDays: number;
  readonly futureDays: number;
  readonly totalDays: number;
  readonly todayFrac: number;
  readonly dateToFrac: (date: string) => number;
}

export interface AxisTick {
  readonly date: string;
  readonly label: string;
  readonly frac: number;
}

/**
 * 足種別に応じた実効表示期間を返す。
 * 月足・年足は足の本数が少なくなりすぎないよう最低5年に広げる。
 */
export function effectiveRangeForTf(range: HeroRangeKey, tf: Tf): HeroRangeKey {
  if (tf === "m" || tf === "y") return "5y";
  return range;
}

/**
 * 選択期間から5年へ自動拡張した際の短い注記を返す（拡張なしは undefined）。
 */
export function rangeAutoExpandNote(
  selectedRange: HeroRangeKey,
  tf: Tf,
): string | undefined {
  if (tf === "m" && selectedRange !== "5y") return "月足は5年表示";
  if (tf === "y" && selectedRange !== "5y") return "年足は5年表示";
  return undefined;
}

function resolveFutureEndpoint(
  todayJst: string,
  effectiveRange: HeroRangeKey,
  tf: Tf,
): { to: string; futureDays: number } {
  if (tf === "w") {
    return {
      to: addDays(todayJst, HERO_WEEKLY_FUTURE_DAYS),
      futureDays: HERO_WEEKLY_FUTURE_DAYS,
    };
  }
  if (tf === "m") {
    const to = addBars(todayJst, "m", 6);
    return { to, futureDays: Math.max(1, diffDays(todayJst, to)) };
  }
  if (tf === "y") {
    const to = addBars(todayJst, "y", 3);
    return { to, futureDays: Math.max(1, diffDays(todayJst, to)) };
  }
  const futureDays = HERO_FUTURE_DAYS[effectiveRange];
  return { to: addDays(todayJst, futureDays), futureDays };
}

/**
 * 全行で共通に使う時間軸（過去側 + 今日 + 未来側）を作る。
 * 今日の位置を常に左から 72% に固定し、過去を [0, 0.72]、未来を [0.72, 1] に区分線形で割り当てる。
 * dateToFrac は範囲外を 0..1 にクランプし、同じ日付はどの行でも同じ割合になる。
 */
export function buildAxis({
  todayJst,
  range,
  tf = "d",
}: BuildAxisInput): HeroAxis {
  const effectiveRange = effectiveRangeForTf(range, tf);
  const pastDays = RANGES[effectiveRange].days;
  const { to, futureDays } = resolveFutureEndpoint(
    todayJst,
    effectiveRange,
    tf,
  );
  const from = addDays(todayJst, -pastDays);
  const totalDays = pastDays + futureDays;

  const dateToFrac = (date: string): number => {
    const offset = diffDays(from, date);
    if (offset <= 0) return 0;
    if (offset <= pastDays) {
      return (offset / pastDays) * HERO_TODAY_FRAC;
    }
    const futureOffset = offset - pastDays;
    if (futureOffset >= futureDays) return 1;
    return (
      HERO_TODAY_FRAC + (futureOffset / futureDays) * (1 - HERO_TODAY_FRAC)
    );
  };

  return {
    range: effectiveRange,
    selectedRange: range,
    tf,
    from,
    today: todayJst,
    to,
    pastDays,
    futureDays,
    totalDays,
    todayFrac: HERO_TODAY_FRAC,
    dateToFrac,
  };
}

/**
 * 時間軸の目盛りを返す。
 * - d: 3m・1y は月初（YYYY-MM-01）、5y は年初（YYYY-01-01）
 * - w: 月初（週の本数は数字で出さない）
 * - m: 年初と半年（1月・7月）
 * - y: 年（YYYY-01-01）
 */
export function axisTicks(axis: HeroAxis): AxisTick[] {
  const ticks: AxisTick[] = [];
  const startY = Number(axis.from.slice(0, 4));
  const endY = Number(axis.to.slice(0, 4));

  if (axis.tf === "y" || (axis.tf === "d" && axis.range === "5y")) {
    for (let y = startY; y <= endY; y++) {
      const date = `${y}-01-01`;
      if (date >= axis.from && date <= axis.to) {
        ticks.push({
          date,
          label: `${y}`,
          frac: axis.dateToFrac(date),
        });
      }
    }
    return ticks;
  }

  if (axis.tf === "m") {
    for (let y = startY; y <= endY; y++) {
      for (const m of [1, 7] as const) {
        const date = `${y}-${String(m).padStart(2, "0")}-01`;
        if (date >= axis.from && date <= axis.to) {
          ticks.push({
            date,
            label: m === 1 ? `${y}/1` : `${m}月`,
            frac: axis.dateToFrac(date),
          });
        }
      }
    }
    return ticks;
  }

  let y = startY;
  let m = Number(axis.from.slice(5, 7));
  const endM = Number(axis.to.slice(5, 7));

  while (y < endY || (y === endY && m <= endM)) {
    const date = `${y}-${String(m).padStart(2, "0")}-01`;
    if (date >= axis.from && date <= axis.to) {
      ticks.push({
        date,
        label: m === 1 ? `${y}/1` : `${m}月`,
        frac: axis.dateToFrac(date),
      });
    }
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }

  return ticks;
}
