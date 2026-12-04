import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { getMonthDirections } from "@/lib/kigakuContent";
import { generateBoard, getClassicalYearStar } from "@/utils/ephemerisEngine";
import { solarTermsForYear } from "@/lib/kanshi";

/**
 * 公開記事の数値をエンジンと照合する。
 *
 * 12 月の九星月運シリーズ（kyusei-2026-12-*、まとめ 1 本と星ごと 9 本）は、
 * 月盤での位置（宮と方位）、年盤での位置、12 月の月盤の吉方位、期間
 * （大雪〜小寒）を**具体的な値**で書いている。記事は散文なので、エンジンや
 * 暦の修正で値が変わっても誰も気付かない。/houi/2026/{星}/12 と同じ関数
 * （getMonthDirections）に当てて、記事と頁が食い違わないようにする。
 *
 * 記事の文の形が変わったら、このテストも一緒に直すこと。
 */

const DIR = join(__dirname, "../content/blog");
const read = (slug: string) =>
  readFileSync(join(DIR, `${slug}.md`), "utf-8").replace(/\*\*/g, "");

const STARS = [
  { star: 1, name: "一白水星", slug: "kyusei-2026-12-ippaku-suisei" },
  { star: 2, name: "二黒土星", slug: "kyusei-2026-12-jikoku-dosei" },
  { star: 3, name: "三碧木星", slug: "kyusei-2026-12-sanpeki-mokusei" },
  { star: 4, name: "四緑木星", slug: "kyusei-2026-12-shiroku-mokusei" },
  { star: 5, name: "五黄土星", slug: "kyusei-2026-12-goou-dosei" },
  { star: 6, name: "六白金星", slug: "kyusei-2026-12-roppaku-kinsei" },
  { star: 7, name: "七赤金星", slug: "kyusei-2026-12-shichiseki-kinsei" },
  { star: 8, name: "八白土星", slug: "kyusei-2026-12-happaku-dosei" },
  { star: 9, name: "九紫火星", slug: "kyusei-2026-12-kyushi-kasei" },
] as const;

const JP: Record<string, string> = {
  N: "北",
  NE: "北東",
  E: "東",
  SE: "南東",
  S: "南",
  SW: "南西",
  W: "西",
  NW: "北西",
};
/** 後天八卦の宮 → 方位 */
const PALACE: Record<string, string> = {
  坎宮: "北",
  艮宮: "北東",
  震宮: "東",
  巽宮: "南東",
  離宮: "南",
  坤宮: "南西",
  兌宮: "西",
  乾宮: "北西",
};

/** 盤の上で star が座る方位（中宮なら "中宮"） */
function seatOf(board: Record<string, number>, star: number): string {
  const dir = Object.keys(JP).find((d) => board[d] === star);
  return dir ? JP[dir] : "中宮";
}

const month = getMonthDirections(2026, 12, 1);
const monthBoard = generateBoard(month.centerStar) as Record<string, number>;
const yearBoard = generateBoard(
  getClassicalYearStar(new Date(Date.UTC(2026, 5, 1))),
) as Record<string, number>;

describe("12 月の九星月運: 期間と中宮", () => {
  it("12 月の月盤の中宮は七赤金星", () => {
    expect(month.centerStar).toBe(7);
    expect(read("kyusei-2026-12-monthly-fortune")).toContain(
      "月盤の中宮は七赤金星",
    );
  });

  it("期間は大雪（12 月 7 日）から小寒（2027 年 1 月 5 日）まで", () => {
    const taisetsu = solarTermsForYear(2026).find((t) => t.name === "大雪")!;
    const shokan = solarTermsForYear(2027).find((t) => t.name === "小寒")!;
    expect(taisetsu.atJst.slice(0, 10)).toBe("2026-12-07");
    expect(shokan.atJst.slice(0, 10)).toBe("2027-01-05");
    for (const { slug } of STARS) {
      expect(read(slug), slug).toContain(
        "12月7日（大雪）から、次の節入り（2027年1月5日・小寒）まで",
      );
    }
  });
});

describe.each(STARS)("12 月の九星月運: $name", ({ star, name, slug }) => {
  const md = read(slug);

  it("月盤での位置（宮と方位）がエンジンの月盤と一致する", () => {
    const seat = seatOf(monthBoard, star);
    if (seat === "中宮") {
      expect(md).toContain(`2026年12月の月盤で、${name}は中宮`);
      return;
    }
    const m = md.match(
      new RegExp(`2026年12月の月盤で、${name}は(.宮)（([^）]+)）に入ります`),
    );
    expect(m, "月盤の位置の文が見つからない").toBeTruthy();
    expect(m![2]).toBe(seat);
    expect(PALACE[m![1]]).toBe(seat);
  });

  it("年盤での位置がエンジンの 2026 年盤と一致する", () => {
    const seat = seatOf(yearBoard, star);
    const expected =
      seat === "中宮"
        ? `2026年の年盤では、${name}は中宮に入ります`
        : `2026年の年盤では、${name}は${seat}にあります`;
    expect(md).toContain(expected);
  });

  it("12 月の月盤の吉方位が /houi の月の頁と一致する", () => {
    const good = getMonthDirections(2026, 12, star)
      .verdicts.filter((v) => v.kind === "good")
      .map((v) => v.jp);
    const m = md.match(
      new RegExp(`${name}の12月の月盤では、吉方位は([^。]+?)です。`),
    );
    expect(m, "月盤の吉方位の文が見つからない").toBeTruthy();
    const written = m![1] === "なし" ? [] : m![1].split("・");
    expect([...written].sort()).toEqual([...good].sort());
    if (good.length === 0) {
      expect(md).toContain(`12月の月盤では、${name}に吉方位は出ていません`);
    }
  });
});

describe("12 月の九星月運: まとめ記事の表", () => {
  it("9 つの星の月盤での位置が、星ごとの記事とエンジンに一致する", () => {
    const md = read("kyusei-2026-12-monthly-fortune");
    for (const { star, name } of STARS) {
      const m = md.match(new RegExp(`\\| ${name} \\| ([^|]+?)\\s*\\|`));
      expect(m, `${name} の行が無い`).toBeTruthy();
      const seat = seatOf(monthBoard, star);
      const cell = m![1].trim();
      if (seat === "中宮") expect(cell).toBe("中宮");
      else
        expect(cell).toBe(
          `${Object.keys(PALACE).find((p) => PALACE[p] === seat)}（${seat}）`,
        );
    }
  });
});
