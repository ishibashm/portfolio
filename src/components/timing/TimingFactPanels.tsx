import Link from "next/link";
import { AstroFactPanel } from "@/components/timing/AstroFactPanel";
import { SocialCalendarPanel } from "@/components/timing/SocialCalendarPanel";

export function TimingFactPanels({
  year,
  month,
}: {
  year: number;
  month: number;
}) {
  return (
    <section
      data-timing-fact-panels
      aria-labelledby="timing-fact-panels-heading"
      className="mt-10 border-t border-theme-border pt-8 space-y-5"
    >
      <header className="space-y-2">
        <h2
          id="timing-fact-panels-heading"
          className="text-xl font-bold font-serif text-ink"
        >
          あわせて見渡せる事実の記録（参考）
        </h2>
        <p className="max-w-[70ch] text-xs leading-relaxed text-ink-muted">
          暦の吉凶とは別に、計算で日時が決まる天文の出来事と、世の中の公表日程を並べています。上の表示とは合算していません。
        </p>
      </header>

      <div className="grid gap-6 lg:grid-cols-2">
        <AstroFactPanel year={year} month={month} headingLevel={3} />
        <SocialCalendarPanel year={year} month={month} headingLevel={3} />
      </div>

      <div className="flex flex-wrap gap-x-6 gap-y-2 text-xs text-ink-muted">
        <Link
          href="/rekishi"
          prefetch={false}
          className="text-accent underline hover:opacity-80"
        >
          人が決断に使ってきた手がかりの歴史を見る
        </Link>
        <Link
          href={`/koyomi-jijitsu?year=${year}`}
          prefetch={false}
          className="text-accent underline hover:opacity-80"
        >
          1年ぶんの事実カレンダーを見る
        </Link>
      </div>
    </section>
  );
}
