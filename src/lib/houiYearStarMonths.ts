import { houiPublishedYears } from "@/lib/houiCanonicalPath";
import { solarTermsForYear } from "@/lib/kanshi";
import {
  getMonthDirections,
  getYearDirections,
  MONTHS,
  type DirectionVerdict,
} from "@/lib/kigakuContent";

/**
 * 本命星別ページ（/houi/{年}/{星}）の月別早見表の 1 行。
 *
 * 年まとめ（/houi/{年}）の「年月とも吉の月」と、本命星別ページの表・FAQ・
 * 「引越しに向く月」を同じ計算から出すために、頁から切り出した
 * （中身は頁にあった計算そのまま。判定は変えていない。
 *   __tests__/houiYearStarMonths.test.ts が旧実装と全年×全星で照合する）。
 */
export interface YearStarMonthRow {
  month: number;
  monthlyGood: DirectionVerdict[];
  monthlyBad: DirectionVerdict[];
  /** 年盤と月盤の両方で吉の方位。1 月の年盤は前年を使う */
  bothGood: DirectionVerdict[];
  bothText: string;
  goodText: string;
  badText: string;
}

export function yearStarMonthRows(
  year: number,
  star: number,
): YearStarMonthRow[] {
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

/** 「年月とも吉」の方位がある月だけ。 */
export function movingMonthRows(
  year: number,
  star: number,
): YearStarMonthRow[] {
  return yearStarMonthRows(year, star).filter((row) => row.bothGood.length > 0);
}

/**
 * 年盤が替わると、その本命星の方位がどう変わるか（from 年 → to 年）。
 * どちらの年も、本命星別ページの表と同じ getYearDirections の判定。
 */
export function yearBoardChange(from: number, to: number, star: number) {
  const before = getYearDirections(from, star, "classical").verdicts;
  const after = getYearDirections(to, star, "classical").verdicts;
  const wasGood = (v: DirectionVerdict) =>
    before.some((b) => b.direction === v.direction && b.kind === "good");
  const rows = yearStarMonthRows(to, star);
  return {
    /** 続けて吉 */
    kept: after.filter((v) => v.kind === "good" && wasGood(v)),
    /** 新しく吉になる */
    gained: after.filter((v) => v.kind === "good" && !wasGood(v)),
    /** 吉ではなくなる（値は to 年の判定） */
    lost: after.filter((v) => v.kind !== "good" && wasGood(v)),
    /** to 年 1 月の月盤。年盤は from 年を使う（立春の前） */
    january: rows[0],
    /** 立春の後で、年盤と月盤が最初にそろう月 */
    first: rows.slice(1).find((row) => row.bothGood.length > 0) ?? null,
  };
}

/** その年の年盤が終わる時刻（翌年の立春）。renderedAt は頁を描いた時刻。 */
export function yearBoardEnd(year: number, now = new Date()) {
  const term = solarTermsForYear(year + 1).find((t) => t.name === "立春");
  if (!term) return null;
  return {
    at: Date.parse(term.atJst),
    label: risshunLabel(year + 1),
    renderedAt: now.getTime(),
  };
}

/** 年が明けても立春までまだ使う年盤で、その年の頁が公開されているか。 */
export function isBoardStillValid(year: number, now = new Date()): boolean {
  const end = yearBoardEnd(year, now);
  return (
    end !== null &&
    end.renderedAt < end.at &&
    houiPublishedYears(now).includes(year)
  );
}

/**
 * その年の立春の時刻（日本時間・計算値）を「2027年2月4日 5時46分」の形で返す。
 * 盤の切り替えと同じ太陽黄経の計算（kanshi の solarTermsForYear）から引く。
 */
export function risshunLabel(year: number): string {
  const term = solarTermsForYear(year).find((t) => t.name === "立春");
  if (!term) return `${year}年2月4日ごろ`;
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(term.atJst);
  if (!m) return `${year}年2月4日ごろ`;
  return `${Number(m[1])}年${Number(m[2])}月${Number(m[3])}日 ${Number(m[4])}時${Number(m[5])}分`;
}
