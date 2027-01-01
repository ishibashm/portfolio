import Link from "next/link";
import { houiPublishedYears } from "@/lib/houiCanonicalPath";
import { risshunLabel, yearBoardChange } from "@/lib/houiYearStarMonths";
import {
  currentYearInJapan,
  formatDate,
  kigakuMonthRange,
  STAR_NAMES,
} from "@/lib/kigakuContent";

/**
 * 「立春の前に動くか、後に動くか」に答える節（/houi/{年}/{星}）。
 *
 * 年盤は 1 月 1 日ではなく立春で替わるので、年の変わり目に探す人は前後 2 年の
 * 答えが要る。過ぎた年の頁では翌年との違いを、それ以外では前の年との違いを出し、
 * もう片方の年の同じ本命星へ進めるようにする。
 */
export function YearBoardChange({
  year,
  star,
}: {
  year: number;
  star: number;
}) {
  const from = year < currentYearInJapan() ? year : year - 1;
  const to = from + 1;
  const other = from === year ? to : from;
  const name = STAR_NAMES[star];
  const { kept, gained, lost, january, first } = yearBoardChange(
    from,
    to,
    star,
  );
  const names = (items: { jp: string }[]) =>
    items.map((v) => v.jp).join("・") || "なし";
  const firstRange = first ? kigakuMonthRange(to, first.month) : null;
  const januaryRange = kigakuMonthRange(to, 1);

  return (
    <section
      aria-labelledby="houi-year-change-heading"
      data-testid="houi-year-change"
      className="mt-8"
    >
      <h2
        id="houi-year-change-heading"
        className="text-xl font-bold font-serif border-b border-theme-border pb-2"
      >
        {name}の方位は{to}年の立春でどう変わるか
      </h2>
      <p className="mt-4 max-w-[70ch] text-sm leading-relaxed text-ink">
        年盤は{risshunLabel(to)}（立春、日本時間・計算値）に{from}年から{to}
        年へ替わります。それより前に引越すなら{from}年、後なら{to}
        年の年盤で見ます。下の方位は一般的な九星気学の判定で、占い上の目安です。
      </p>
      <dl className="mt-3 grid gap-2 text-sm leading-relaxed sm:grid-cols-[auto_1fr] sm:gap-x-4">
        <dt className="font-bold">続けて吉の方位</dt>
        <dd className="text-theme-good">{names(kept)}</dd>
        <dt className="font-bold">新しく吉になる方位</dt>
        <dd className="text-theme-good">{names(gained)}</dd>
        <dt className="font-bold">吉ではなくなる方位</dt>
        <dd className="text-theme-bad">
          {lost.map((v) => `${v.jp}（${v.label}）`).join("、") || "なし"}
        </dd>
        <dt className="font-bold">立春の前に動くなら</dt>
        <dd>
          {formatDate(januaryRange.start)}〜{formatDate(januaryRange.end)}
          の月盤では、
          {january.bothGood.length
            ? `${january.bothText}が年盤・月盤とも吉です。`
            : "年盤・月盤とも吉の方位はありません。"}
        </dd>
        <dt className="font-bold">立春の後に動くなら</dt>
        <dd>
          {first && firstRange
            ? `年盤・月盤とも吉の方位が最初にそろうのは${to}年${first.month}月（${formatDate(firstRange.start)}〜${formatDate(firstRange.end)}）の${first.bothText}です。`
            : `${to}年は、年盤・月盤とも吉の方位がそろう月がありません。`}
        </dd>
      </dl>
      {houiPublishedYears().includes(other) && (
        <p className="mt-3 text-sm">
          <Link
            prefetch={false}
            href={`/houi/${other}/${star}`}
            className="text-accent underline"
          >
            {other}年の{name}の吉方位と引越しに向く月
          </Link>
        </p>
      )}
    </section>
  );
}
