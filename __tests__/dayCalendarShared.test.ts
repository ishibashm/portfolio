import { describe, expect, it } from "vitest";
import {
  clearAuspiciousDayCaches,
  dayCalendarFor,
  judgeDayWithBoards,
  type DayCalendar,
} from "@/utils/auspiciousDays";
import { directionBoardInstant } from "@/utils/boardInstant";
import {
  generateBoard,
  getCurrentEnvironmentalFrequencies,
  getCurrentZodiac,
} from "@/utils/ephemerisEngine";
import { DEFAULT_TENCHUSATSU_MODE } from "@/utils/tenchusatsuPolicy";

/*
  その日の暦を出発地どうしで使い回しても、答えが変わらないこと。

  旧実装（経度ごとに、その評価時刻で全部計算する）をここに写し、2026〜2029 年の
  全日で突き合わせる。使い回してはいけないのは評価時刻の幅に節入りが来る日だけ
  なので、節入りの前後は経度を細かく、ほかの日は両端で見る。
  節入りの見張り（dayCalendarFor の solarMonthAt の比較）を外すと落ちる。
*/
function legacyCalendar(date: Date, lon: number): DayCalendar {
  const instant = directionBoardInstant(date, 0, lon);
  const env = getCurrentEnvironmentalFrequencies(instant, lon, "independent");
  const zodiacs = getCurrentZodiac(instant, lon);
  return {
    yearStar: env.classicalYearStar,
    monthStar: env.classicalMonthStar,
    dayStar: env.classicalDayStar,
    yearZodiac: zodiacs.yearZodiac,
    monthZodiac: zodiacs.monthZodiac,
    dayZodiac: zodiacs.dayZodiac,
  };
}

const DAY_MS = 86_400_000;
const noon = (y: number, m: number, d: number) =>
  Date.UTC(y, m - 1, d, 3, 0, 0);
/** 石垣・福岡・東京・根室と、使い回す範囲の両端・範囲の外。 */
const LONS = [122, 124.16, 130.4, 139.6917, 145.58, 154, 121, 155];
const ENDS = [122, 154];

describe("その日の暦の使い回し", () => {
  it.each([2026, 2027, 2028, 2029])(
    "%i 年の全日で、経度ごとに計算した旧実装と一致する",
    (year) => {
      clearAuspiciousDayCaches();
      const diff: string[] = [];
      for (let t = noon(year, 1, 1); t < noon(year + 1, 1, 1); t += DAY_MS) {
        const date = new Date(t);
        // 節入りは毎月 3〜9 日に来る。
        const day = date.getUTCDate();
        for (const lon of day >= 3 && day <= 9 ? LONS : ENDS) {
          const want = legacyCalendar(date, lon);
          const got = dayCalendarFor(date, lon);
          if (JSON.stringify(got) !== JSON.stringify(want))
            diff.push(`${date.toISOString()} ${lon}`);
        }
      }
      expect(diff).toEqual([]);
    },
    120_000,
  );

  it("節入りをまたぐ日は、経度によって答えが分かれるまま残る", () => {
    // 2026-12-07 大雪（boardInstant.ts に記録のある、正午前後に節入りが来る日）
    clearAuspiciousDayCaches();
    const date = new Date(noon(2026, 12, 7));
    const west = dayCalendarFor(date, 124.16);
    const east = dayCalendarFor(date, 153);
    expect(west.monthStar).not.toBe(east.monthStar);
  });

  it("ふつうの日は、出発地が違っても計算は 1 回で済む", () => {
    clearAuspiciousDayCaches();
    const date = new Date(noon(2026, 12, 21));
    expect(dayCalendarFor(date, 141.35)).toBe(dayCalendarFor(date, 127.68));
  });

  it("判定の盤と空亡も、旧実装の暦と一致する", () => {
    clearAuspiciousDayCaches();
    const voidZodiacs = ["子", "丑"];
    for (let i = 0; i < 366; i += 3) {
      const date = new Date(noon(2026, 12, 1) + i * DAY_MS);
      for (const lon of [124.16, 145.58]) {
        const want = legacyCalendar(date, lon);
        const { boards, verdicts } = judgeDayWithBoards(date, {
          honmeiStar: 4,
          voidZodiacs,
          lon,
          tenchusatsuMode: DEFAULT_TENCHUSATSU_MODE,
        });
        expect(boards).toEqual({
          year: generateBoard(want.yearStar),
          month: generateBoard(want.monthStar),
          day: generateBoard(want.dayStar),
        });
        expect(verdicts.N.voidScopes).toEqual({
          year: voidZodiacs.includes(want.yearZodiac),
          month: voidZodiacs.includes(want.monthZodiac),
          day: voidZodiacs.includes(want.dayZodiac),
        });
      }
    }
  });
});
