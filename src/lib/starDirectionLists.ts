import { solarTermsForYear } from "@/lib/kanshi";
import {
  getMonthDirections,
  getYearDirections,
  kigakuMonthRange,
  STAR_NAMES,
  STARS,
  type DirectionVerdict,
} from "@/lib/kigakuContent";
import { toJapanDateString } from "@/utils/japanDate";

/**
 * 公開 MCP の「9 星の一覧」。月盤と年盤で同じ形にそろえる。
 *
 * 判定はしない。/calendar/YYYY-MM の「本命星別・吉方位（月盤）」と
 * /houi/{年} の早見表が使う関数（getMonthDirections・getYearDirections）の
 * 答えを、吉・凶・平に分けて短く並べるだけ。方位ごとの説明文（note）は
 * 9 星ぶん並べると大半が同じ文の繰り返しになるので載せない。
 */
export interface StarDirectionRow {
  star: number;
  name: string;
  lucky: string[];
  /** 「北西（暗剣殺）」のように理由を添える */
  unlucky: string[];
  neutral: string[];
}

function rowOf(star: number, verdicts: DirectionVerdict[]): StarDirectionRow {
  const of = (kind: DirectionVerdict["kind"]) =>
    verdicts.filter((v) => v.kind === kind);
  return {
    star,
    name: STAR_NAMES[star],
    lucky: of("good").map((v) => v.jp),
    unlucky: of("bad").map((v) => `${v.jp}（${v.label}）`),
    neutral: of("neutral").map((v) => v.jp),
  };
}

/** その月の月盤を 9 星ぶん。期間は日本時間の日付で、両端を含む。 */
export function monthStarDirections(year: number, month: number) {
  const { start, end, centerStar } = kigakuMonthRange(year, month);
  return {
    year,
    month,
    start: toJapanDateString(start),
    end: toJapanDateString(end),
    centerStar,
    centerStarName: STAR_NAMES[centerStar],
    stars: STARS.map((star) =>
      rowOf(star, getMonthDirections(year, month, star).verdicts),
    ),
    note: `月盤だけの一覧です。start〜end は日本時間の日付で両端を含みます。引越しは年盤と月盤の両方で見ます。この月の年盤は get_year_directions の ${month === 1 ? year - 1 : year}年です。`,
  };
}

function risshunAt(year: number): string {
  const term = solarTermsForYear(year).find((t) => t.name === "立春");
  if (!term) throw new Error(`${year}年の立春を計算できません。`);
  return term.atJst;
}

/**
 * その年の年盤。期間は立春の日〜翌年の立春の前日（日本時間、両端を含む）。
 *
 * 立春当日は /houi/{年} と同じく**時刻**で切り替わるので、時刻も返す。
 * 日単位の判定と月盤の期間は正午の時点で見るため、立春が正午より後の年
 * （2028 年など、およそ半分）は 1 日ずれる。黙って食い違わせず note に書く。
 */
export function yearStarDirections(year: number, star?: number) {
  const risshun = risshunAt(year);
  const nextRisshun = risshunAt(year + 1);
  const dayBeforeNext = new Date(
    new Date(nextRisshun).getTime() - 24 * 3_600_000,
  );
  const { centerStar } = getYearDirections(year, 1);
  return {
    year,
    start: risshun.slice(0, 10),
    end: toJapanDateString(dayBeforeNext),
    risshun,
    nextRisshun,
    centerStar,
    centerStarName: STAR_NAMES[centerStar],
    stars: (star === undefined ? STARS : [star]).map((s) =>
      rowOf(s, getYearDirections(year, s).verdicts),
    ),
    note: `年盤だけの一覧です。start〜end は日本時間の日付で両端を含みます。${year}年1月1日から立春の前までは${year - 1}年の年盤を使います。立春当日は risshun の時刻（計算値）に切り替わります。judge_directions と月盤の期間は正午の時点で見るため、立春が正午より後の年は翌日から切り替わります。引越しは年盤と月盤（get_month_directions）の両方で見ます。`,
  };
}
