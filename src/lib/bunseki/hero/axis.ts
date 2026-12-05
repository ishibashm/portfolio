import { addDays, diffDays } from "../anomalyRules";
import { RANGES, type RangeKey } from "../timeline";

export type HeroRangeKey = RangeKey;

export const HERO_FUTURE_DAYS: Readonly<Record<HeroRangeKey, number>> = {
  "3m": 45,
  "1y": 60,
  "5y": 60,
};

/** 今日の縦線を左から固定比率（72%）に置き、過去 [0, 0.72]・未来 [0.72, 1] を区分線形で割り当てる。 */
export const HERO_TODAY_FRAC = 0.72;

export interface BuildAxisInput {
  readonly todayJst: string;
  readonly range: HeroRangeKey;
}

export interface HeroAxis {
  readonly range: HeroRangeKey;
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
 * 全行で共通に使う時間軸（過去側 + 今日 + 未来側）を作る。
 * 今日の位置を常に左から 72% に固定し、過去を [0, 0.72]、未来を [0.72, 1] に区分線形で割り当てる。
 * dateToFrac は範囲外を 0..1 にクランプし、同じ日付はどの行でも同じ割合になる。
 */
export function buildAxis({ todayJst, range }: BuildAxisInput): HeroAxis {
  const pastDays = RANGES[range].days;
  const futureDays = HERO_FUTURE_DAYS[range];
  const from = addDays(todayJst, -pastDays);
  const to = addDays(todayJst, futureDays);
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
    range,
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
 * 3m・1y は月初（YYYY-MM-01）、5y は年初（YYYY-01-01）。
 */
export function axisTicks(axis: HeroAxis): AxisTick[] {
  const ticks: AxisTick[] = [];
  const startY = Number(axis.from.slice(0, 4));
  const endY = Number(axis.to.slice(0, 4));

  if (axis.range === "5y") {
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
