import type { CalendarDay, MonthlyCalendar } from "@/lib/monthlyCalendar";

/**
 * 月別の日取りページ（/calendar/YYYY-MM）の「いちばん良い日（1日厳選）」。
 *
 * **向く日の判定（monthlyCalendar の recommended）は変えない。**その中から
 * 1 日を選ぶ並べ方だけをここに置く。選び方は頁にそのまま書く（下の
 * BEST_DAY_RULE）ので、読む人が同じ手順で確かめられる。
 *
 * 1. 暦の吉の重なり：天赦日 2 点、一粒万倍日 1 点、大安 1 点の合計が大きい日
 * 2. 同点なら、その月の月盤の期間（節入り以降）に入る日。下の本命星ごとの
 *    吉方位の表がそのまま使える
 * 3. それでも同点なら土日（休みの日に動ける人が多い）
 * 4. それでも同点なら早い日
 */
export const BEST_DAY_RULE =
  "向く日のうち、天赦日・一粒万倍日・大安の重なりが多い日を選び、同じなら節入り後（この月の月盤）の日、土日、早い日の順で1日に絞っています。";

export interface BestMovingDay {
  day: CalendarDay;
  /** この月の月盤（節入り以降）に入るか */
  inTerm: boolean;
  isWeekend: boolean;
  /** 「大安・一粒万倍日」のような暦の吉の並び */
  marks: string[];
}

function scoreOf(d: CalendarDay): number {
  return (
    (d.luckyLabels.includes("天赦日") ? 2 : 0) +
    (d.luckyLabels.includes("一粒万倍日") ? 1 : 0) +
    (d.rokuyo === "大安" ? 1 : 0)
  );
}

function marksOf(d: CalendarDay): string[] {
  return [...(d.rokuyo === "大安" ? ["大安"] : []), ...d.luckyLabels];
}

export function pickBestMovingDay(
  cal: Pick<MonthlyCalendar, "recommended" | "termStart">,
): BestMovingDay | null {
  if (cal.recommended.length === 0) return null;
  const ranked = cal.recommended
    .map((day) => ({
      day,
      score: scoreOf(day),
      inTerm: day.date >= cal.termStart,
      isWeekend: day.weekday === 0 || day.weekday === 6,
    }))
    .sort(
      (a, b) =>
        b.score - a.score ||
        Number(b.inTerm) - Number(a.inTerm) ||
        Number(b.isWeekend) - Number(a.isWeekend) ||
        a.day.day - b.day.day,
    );
  const best = ranked[0];
  return {
    day: best.day,
    inTerm: best.inTerm,
    isWeekend: best.isWeekend,
    marks: marksOf(best.day),
  };
}
