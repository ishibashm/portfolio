import { MonthlyDirectionsAnchor } from "@/components/houi/MonthlyDirectionsAnchor";
import { termsInRange } from "@/lib/kichihouiPlanner";
import { toJapanDateString, todayInJapan } from "@/utils/japanDate";

/** 控えの頁が古くなっても正しい月を選べるように渡しておく日数。 */
const LOOKAHEAD_DAYS = 90;

/**
 * 「今月の本命星別・吉方位」（/calendar/YYYY-MM の月盤の表）へのリンク。
 *
 * 今月は暦の 1 日ではなく節入りで決める。2027-01-01〜05 はまだ 2026 年 12 月の
 * 月盤なので /calendar/2026-12 の表へ送る。範囲は表の適用期間と同じ
 * kigakuMonthRange から引く（termsInRange）。
 */
export function MonthlyDirectionsLink({ className }: { className?: string }) {
  const now = new Date();
  const today = todayInJapan(now);
  const until = toJapanDateString(
    new Date(now.getTime() + LOOKAHEAD_DAYS * 86400000),
  );
  const terms = termsInRange(today, until).map(
    ({ year, month, start, end }) => ({ year, month, start, end }),
  );
  return (
    <MonthlyDirectionsAnchor
      terms={terms}
      renderedOn={today}
      className={className}
    />
  );
}
