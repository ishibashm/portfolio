import { contentYears, STAR_NAMES } from "@/lib/kigakuContent";
import { calendarMonths, calendarMonthSlug } from "@/lib/calendarMonths";

/**
 * llms.txt / llms-full.txt に載せる「年で引く方位の頁」と「月で引く日取りの頁」。
 *
 * 以前の llms.txt は機能の入口（/houi、/calendar）だけ、llms-full.txt は
 * 記事と年単位の暦（/calendar/2027）だけで、検索で表示の多い
 * /houi/2027・/houi/2027/4・/houi/2028/7・/calendar/2027-02・/calendar/2027-03
 * のような頁が AI 向けの案内に 1 つも無かった（2026-12-20 の監査 P1-4）。
 *
 * 年と月は頁の生成範囲と同じ定義から作る。手で並べると年が替わったときに
 * 古い年だけが残る。
 * - 年: contentYears()（/houi/[year] と /houi/[year]/[star] の静的生成と同じ）
 * - 月: calendarMonths()（/calendar の入口に並ぶ今月から 18 か月）
 *
 * 判定の中身（どの方位が吉か）はここに書かない。本命星と出発地で変わり、
 * 頁の側が計算して出すため。案内は「何が載っている頁か」だけにする。
 */

/** 本命星別の 9 頁を 1 行にまとめたリンク。 */
function starLinks(baseUrl: string, year: number): string {
  return Object.entries(STAR_NAMES)
    .map(([n, name]) => `[${name}](${baseUrl}/houi/${year}/${n})`)
    .join(" / ");
}

/** 年ごとの吉方位の頁。1 年 1 行で、本命星別の 9 頁も同じ行に添える。 */
export function llmsYearDirectionLines(baseUrl: string): string {
  return contentYears()
    .map(
      (year) =>
        `- [${year}年の吉方位・凶方位（本命星別一覧）](${baseUrl}/houi/${year}): ${year}年の年盤で本命星に関係なく凶になる方位と、本命星ごとの吉方位・月盤の一覧。本命星別: ${starLinks(baseUrl, year)}`,
    )
    .join("\n");
}

/** 月ごとの引越しに向く日の頁。今月から 18 か月を 1 行にまとめる。 */
export function llmsMonthCalendarLine(
  baseUrl: string,
  now: Date = new Date(),
): string {
  const links = calendarMonths(now)
    .map(
      (c) =>
        `[${c.year}年${c.month}月](${baseUrl}/calendar/${calendarMonthSlug(c)})`,
    )
    .join(" / ");
  return `- 月ごとの引越しに向く日（六曜・天赦日・一粒万倍日・土用を日ごとに一覧）: ${links}`;
}
