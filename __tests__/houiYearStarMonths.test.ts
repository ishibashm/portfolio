import { describe, expect, it } from "vitest";
import {
  getMonthDirections,
  getYearDirections,
  MONTHS,
  STARS,
} from "@/lib/kigakuContent";
import {
  movingMonthRows,
  risshunLabel,
  yearStarMonthRows,
} from "@/lib/houiYearStarMonths";
import { solarTermsForYear } from "@/lib/kanshi";

/*
  /houi/[year]/[star] の頁の中にあった月別早見表の計算（2026-12-20 時点の
  master 55d062e7）をそのまま写したもの。切り出した lib が同じ答えを返すことを、
  頁が出す年より広い範囲（2020〜2035 年 × 9 星 × 12 か月）で固定する。
*/
function legacyMonthRows(year: number, star: number) {
  const { verdicts } = getYearDirections(year, star, "classical");
  const prevYearVerdicts = getYearDirections(
    year - 1,
    star,
    "classical",
  ).verdicts;
  return MONTHS.map((month) => {
    const { verdicts: monthly } = getMonthDirections(
      year,
      month,
      star,
      "classical",
    );
    const monthlyGood = monthly.filter((v) => v.kind === "good");
    const monthlyBad = monthly.filter((v) => v.kind === "bad");
    const annual = month === 1 ? prevYearVerdicts : verdicts;
    const bothGood = monthlyGood.filter((v) =>
      annual.some((a) => a.direction === v.direction && a.kind === "good"),
    );
    return {
      month,
      monthlyGood,
      monthlyBad,
      bothGood,
      bothText: bothGood.length ? bothGood.map((v) => v.jp).join("・") : "—",
      goodText: monthlyGood.length
        ? monthlyGood.map((v) => v.jp).join("・")
        : "なし",
      badText: monthlyBad.length
        ? monthlyBad.map((v) => `${v.jp}（${v.label}）`).join("、")
        : "なし",
    };
  });
}

describe("houiYearStarMonths（月別早見表の計算の切り出し）", () => {
  it("2020〜2035年の全星で旧実装と同じ行を返す", () => {
    let movingCount = 0;
    for (let year = 2020; year <= 2035; year++) {
      for (const star of STARS) {
        const rows = yearStarMonthRows(year, star);
        expect(rows).toEqual(legacyMonthRows(year, star));
        const moving = movingMonthRows(year, star);
        expect(moving).toEqual(rows.filter((r) => r.bothGood.length > 0));
        movingCount += moving.length;
      }
    }
    // 空回りしていないこと（年月とも吉の月が 1 件も無い入力で通っていない）
    expect(movingCount).toBeGreaterThan(100);
  });

  it("1月だけ前年の年盤で年月とも吉を決める（年盤を当年にすると答えが変わる入力がある）", () => {
    let differs = 0;
    for (let year = 2020; year <= 2035; year++) {
      for (const star of STARS) {
        const jan = yearStarMonthRows(year, star)[0];
        const current = getYearDirections(year, star, "classical").verdicts;
        const withCurrent = jan.monthlyGood.filter((v) =>
          current.some((a) => a.direction === v.direction && a.kind === "good"),
        );
        if (
          withCurrent.map((v) => v.jp).join() !==
          jan.bothGood.map((v) => v.jp).join()
        ) {
          differs++;
        }
      }
    }
    expect(differs).toBeGreaterThan(0);
  });

  it("立春の表示は節気の計算値（日本時間）から作る", () => {
    for (let year = 2026; year <= 2030; year++) {
      const term = solarTermsForYear(year).find((t) => t.name === "立春")!;
      const [, mm, dd] = term.atJst.slice(0, 10).split("-").map(Number);
      expect(risshunLabel(year)).toMatch(
        new RegExp(`^${year}年${mm}月${dd}日 \\d{1,2}時\\d{1,2}分$`),
      );
    }
    expect(risshunLabel(2027).startsWith("2027年2月4日")).toBe(true);
  });
});
