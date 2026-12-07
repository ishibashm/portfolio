import { describe, it, expect } from "vitest";
import { contentYears, getYearDirections } from "@/lib/kigakuContent";
import { judgeDayAllDirections } from "@/utils/auspiciousDays";
import { forecastAnchorMs } from "@/utils/boardInstant";
import type { StarFrequency } from "@/utils/ephemerisEngine";
import { DEFAULT_TENCHUSATSU_MODE } from "@/utils/tenchusatsuPolicy";

/**
 * /houi の年別頁（getYearDirections）と、道具が実際に通る入口
 * （judgeDayAllDirections）が、同じ年盤の札を出すこと。
 *
 * `lunarNodeNotInJudgement` は年別頁を `calculateVectorCollision`（エンジンの
 * 素の関数）と比べている。道具はその手前に `judgeDayAllDirections` という
 * 包みを通り、太陽時の基準点（forecastAnchorMs）・経度・天中殺の扱いを
 * 足してから盤を引く。**包みの側で年の層に何かが紛れ込んでも、素の関数
 * どうしの比較では見えない。**ここでは包みごと当てる。
 *
 * 年別頁は生年月日を持たない（星ごとの頁）ので、天中殺の 2 支は空で渡す。
 * 天中殺方位は人ごとの札で、頁が出さないのは仕様。
 *
 * 2026-12-07（週替わりの精度チェック (b)）の実測: 2026〜2030 年 × 9 星 ×
 * 8 方位 × 年内 5 日付の 1,800 通りで食い違いは 0。
 */

const YEARS = [
  ...new Set([2026, 2027, 2028, 2029, 2030, ...contentYears()]),
].sort((a, b) => a - b);

// 立春を跨がない範囲。1 月は前年の気学年に属する。
const sampleDays = (y: number) => [
  `${y}-03-01`,
  `${y}-06-01`,
  `${y}-09-01`,
  `${y}-12-15`,
  `${y + 1}-01-20`,
];

describe("年別頁と道具の入口が同じ年盤の札を出す", () => {
  it("記事が出している年をすべて含んでいる", () => {
    for (const y of contentYears()) expect(YEARS).toContain(y);
  });

  it.each(YEARS)("%s 年: 9 星 × 8 方位 × 年内 5 日付", (year) => {
    for (let star = 1; star <= 9; star++) {
      const page = getYearDirections(year, star).verdicts;
      for (const day of sampleDays(year)) {
        const tool = judgeDayAllDirections(
          new Date(forecastAnchorMs(new Date(`${day}T12:00:00+09:00`))),
          {
            honmeiStar: star as StarFrequency,
            voidZodiacs: [],
            lon: 139.6917,
            tenchusatsuMode: DEFAULT_TENCHUSATSU_MODE,
          },
        );
        for (const v of page) {
          expect(
            tool[v.direction].yearLayer ?? "SAFE",
            `${year} 星${star} ${v.jp}（${day}）: 頁は ${v.status}`,
          ).toBe(v.status);
        }
      }
    }
  });
});
