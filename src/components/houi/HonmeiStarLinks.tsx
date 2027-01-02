import Link from "next/link";
import { currentYearInJapan, STAR_NAMES, STARS } from "@/lib/kigakuContent";

function StarRow({
  year,
  headingClassName,
}: {
  year: number;
  headingClassName: string;
}) {
  return (
    <nav
      aria-label={`${year}年の本命星別吉方位`}
      className="w-full max-w-[1700px] my-6"
    >
      <h2 className={headingClassName}>本命星を選んで{year}年の吉方位を見る</h2>
      <div className="mt-3 flex flex-wrap gap-2">
        {STARS.map((star) => (
          <Link
            key={star}
            prefetch={false}
            href={`/houi/${year}/${star}`}
            className="rounded-xl border border-theme-border bg-theme-surface dark:bg-theme-surface px-4 py-3 text-sm hover:bg-theme-accent-soft"
          >
            {STAR_NAMES[star]}
          </Link>
        ))}
      </div>
    </nav>
  );
}

/**
 * 本命星 9 つへの入口。
 *
 * `withNextYear` を付けると、翌年の 9 星と年まとめ・年間の日取りへの入口も
 * 並べる（トップ用）。年末から春にかけては翌年の引越しを調べる人が多いのに、
 * トップからは当年の頁にしか行けず、翌年の年まとめと本命星別ページが
 * Google に索引されていなかった（2026-12 の監査）。
 */
export function HonmeiStarLinks({
  year = currentYearInJapan(),
  withNextYear = false,
  headingClassName = "font-bold",
}: {
  year?: number;
  withNextYear?: boolean;
  /** 見出しの見た目。置く頁の見出しにそろえるとき（ホーム）に渡す */
  headingClassName?: string;
}) {
  if (!withNextYear)
    return <StarRow year={year} headingClassName={headingClassName} />;
  const next = year + 1;
  return (
    <div className="w-full max-w-[1700px]">
      <StarRow year={year} headingClassName={headingClassName} />
      <StarRow year={next} headingClassName={headingClassName} />
      <p
        data-testid="honmei-next-year-links"
        className="-mt-2 mb-6 flex flex-wrap gap-x-4 gap-y-2 text-sm"
      >
        <Link
          prefetch={false}
          href={`/houi/${next}`}
          className="text-accent underline underline-offset-4 dark:text-[#D8B76E]"
        >
          {next}年の吉方位・凶方位（本命星別一覧）
        </Link>
        <Link
          prefetch={false}
          href={`/calendar/${next}`}
          className="text-accent underline underline-offset-4 dark:text-[#D8B76E]"
        >
          {next}年の天赦日・一粒万倍日と引越しに向く日
        </Link>
        <Link
          prefetch={false}
          href="/houi/tenchusatsu"
          className="text-accent underline underline-offset-4 dark:text-[#D8B76E]"
        >
          天中殺の期間を生年月日で調べる
        </Link>
      </p>
    </div>
  );
}
