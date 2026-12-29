import { CALENDAR_MONTH_PAGES_START } from "@/lib/calendarMonths";

/**
 * /houi/[year]/[star] と /houi/[year]/[star]/[month] の正規パス。
 *
 * parseInt は "01" を 1、"1abc" を 1、"02026" を 2026 と読む。
 * そのままだと正規の頁と同じ中身が別 URL で 200 になる。
 * 正規の断片は先頭ゼロも末尾のゴミも無い十進（"2026" "1" "12"）。
 *
 * ビルド時に作る年は kigakuContent の contentYears / monthContentYears と同じ式。
 * 200 で開ける年（過ぎた年を含む）は下の houiPublishedYears が決める。
 * こちらは暦エンジンを引かない（middleware から使うため）。
 * ずれは __tests__/houiCanonicalPath.test.ts が見る。
 */

const STARS = [1, 2, 3, 4, 5, 6, 7, 8, 9];
const MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

export function houiYearInJapan(now = new Date()): number {
  return Number(
    new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Tokyo",
      year: "numeric",
    }).format(now),
  );
}

/** contentYears と同じ。今年・来年・再来年。 */
export function houiContentYears(now = new Date()): number[] {
  const current = houiYearInJapan(now);
  return [current, current + 1, current + 2];
}

/** monthContentYears と同じ。今年と来年。 */
export function houiMonthContentYears(now = new Date()): number[] {
  const current = houiYearInJapan(now);
  return [current, current + 1];
}

/**
 * 200 で開ける年。**年が進んだときにどの年まで残すかは、ここだけで決める。**
 *
 * 一度公開した年は消さない。始まりは月別の暦と同じ 2026 年
 * （CALENDAR_MONTH_PAGES_START）で、それより前は 404。終わりは
 * contentYears / monthContentYears の最後の年のまま。年盤は翌年の立春まで
 * 有効なので、元日に消すとまだ使う盤が 404 になる（/calendar/{年} は
 * 描き直しで、/houi/{年} 以下は年明け最初のデプロイで実際にそうなる作りだった）。
 *
 * 過ぎた年はビルドでは作らない（generateStaticParams は contentYears のまま）。
 * 開かれたときに作るので、年が増えてもビルドの頁数は変わらない。
 */
export function houiPublishedYears(now = new Date()): number[] {
  return yearsFromStart(houiContentYears(now));
}

/** 月盤（/houi/{年}/{星}/{月}）が 200 で開ける年。始まりは上と同じ。 */
export function houiPublishedMonthYears(now = new Date()): number[] {
  return yearsFromStart(houiMonthContentYears(now));
}

function yearsFromStart(years: number[]): number[] {
  const start = CALENDAR_MONTH_PAGES_START.year;
  const last = years[years.length - 1];
  return Array.from(
    { length: Math.max(0, last - start + 1) },
    (_, i) => start + i,
  );
}

/** 正規のパス断片。0 始まりと、数字以外が混ざるものは正規ではない。 */
export function isCanonicalHouiSegment(raw: string): boolean {
  return /^[1-9]\d*$/.test(raw);
}

/**
 * 緩い parseInt では実在する頁になるが、パスが正規ではないとき、
 * 送り先のパスを返す。正規、または送り先が実在しないときは null
 * （404 のまま。実在しない URL へは送らない）。
 */
export function canonicalHouiRedirect(
  pathname: string,
  now = new Date(),
): string | null {
  const parts = pathname.split("/").filter(Boolean);
  if (parts[0] !== "houi") return null;
  if (parts.length !== 3 && parts.length !== 4) return null;

  const yearRaw = parts[1];
  const starRaw = parts[2];
  const monthRaw = parts[3];
  const year = parseInt(yearRaw, 10);
  const star = parseInt(starRaw, 10);
  if (!Number.isInteger(year) || !Number.isInteger(star)) return null;
  if (!houiPublishedYears(now).includes(year) || !STARS.includes(star)) {
    return null;
  }

  if (monthRaw === undefined) {
    if (isCanonicalHouiSegment(yearRaw) && isCanonicalHouiSegment(starRaw)) {
      return null;
    }
    return `/houi/${year}/${star}`;
  }

  const month = parseInt(monthRaw, 10);
  if (!Number.isInteger(month) || !MONTHS.includes(month)) return null;
  if (!houiPublishedMonthYears(now).includes(year)) return null;
  if (
    isCanonicalHouiSegment(yearRaw) &&
    isCanonicalHouiSegment(starRaw) &&
    isCanonicalHouiSegment(monthRaw)
  ) {
    return null;
  }
  return `/houi/${year}/${star}/${month}`;
}
