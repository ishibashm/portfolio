import { KANSHI_BASIS } from "@/lib/kanshi";
import Link from "next/link";
import type { Metadata } from "next";
import { fitMetaDescription } from "@/lib/editorialMeta";
import { notFound } from "next/navigation";
import { AdBanner } from "@/components/ads/AdBanner";
import { ContentDisclaimer } from "@/components/houi/ContentDisclaimer";
import {
  buildMonthlyCalendar,
  calendarMonths,
  publishedCalendarMonths,
  weekdayLabel,
  directionListLabel,
} from "@/lib/monthlyCalendar";
import { calendarMonthNote } from "@/lib/calendarMonthNotes";
import { isPastCalendarMonth } from "@/lib/calendarMonths";
import { STAR_NAMES, houiMonthHref } from "@/lib/kigakuContent";
import { STAR_MEANINGS } from "@/lib/kigakuMeanings";
import { BreadcrumbJsonLd } from "@/components/JsonLd";
import { pageOpenGraph } from "@/lib/siteUrl";
import { TimingFactPanels } from "@/components/timing/TimingFactPanels";
import { YearCalendarView } from "@/components/calendar/YearCalendarView";
import { contentYears } from "@/lib/kigakuContent";
import {
  buildYearlyCalendar,
  eraYearLabel,
  yearDayLabel,
} from "@/lib/yearlyCalendar";

/**
 * 「その月に引越すなら何日か」を月ごとにまとめた記事ページ。
 *
 * 日取りの検索は月が変わるたびに繰り返し起きるのに、これまで入口が
 * /calendar のツールしか無かった。操作しないと何も出ないので、検索から
 * 来た人がそのまま読める形が要る。暦だけで決まる情報を静的に置く。
 */

function parseMonth(slug: string): { year: number; month: number } | null {
  const m = /^(\d{4})-(\d{2})$/.exec(slug);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  if (month < 1 || month > 12) return null;
  if (
    !publishedCalendarMonths().some((c) => c.year === year && c.month === month)
  ) {
    return null;
  }
  return { year, month };
}

/**
 * 年の一覧（/calendar/2027）。同じ段に月（/calendar/2027-03）と年の
 * 2 通りの綴りが来る。App Router は同じ段に動的な区間を 2 つ置けないので、
 * ここで綴りを見て分ける。対象の年は /houi/{年} と同じ（今年から 3 年）。
 */
function parseYear(slug: string): number | null {
  if (!/^\d{4}$/.test(slug)) return null;
  const year = Number(slug);
  return contentYears().includes(year) ? year : null;
}

function yearMetadata(year: number): Metadata {
  const cal = buildYearlyCalendar(year);
  const tensha = cal.tensha.map((t) => yearDayLabel(t.day, false)).join("・");
  const usable = cal.tensha.filter((t) => t.usable).length;
  const title = `${year}年の天赦日・一粒万倍日｜引越しに向く日の年間一覧`;
  const description = fitMetaDescription(
    `${eraYearLabel(year)}の天赦日は${tensha}の${cal.tensha.length}日。仏滅・赤口と土用を避けて引越しに使えるのはこのうち${usable}日です。一粒万倍日${cal.totals.ichiryumanbai}日・大安${cal.totals.taian}日と土用の期間、月ごとの一覧です。`,
  );
  const canonical = `/calendar/${year}`;
  return {
    title,
    description,
    alternates: { canonical },
    openGraph: pageOpenGraph(canonical, title, description, {
      type: "article",
    }),
  };
}

/*
  過ぎた月を noindex に切り替えるため、1 日 1 回は描き直す。静的なままだと
  月が替わっても次のデプロイまで「索引してよい」と出し続ける。
*/
export const revalidate = 86400;

export function generateStaticParams() {
  return [
    ...publishedCalendarMonths().map((c) => ({
      month: `${c.year}-${String(c.month).padStart(2, "0")}`,
    })),
    ...contentYears().map((year) => ({ month: String(year) })),
  ];
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ month: string }>;
}): Promise<Metadata> {
  const slug = (await params).month;
  const yearOnly = parseYear(slug);
  if (yearOnly !== null) return yearMetadata(yearOnly);
  const parsed = parseMonth(slug);
  if (!parsed) return {};
  const { year, month } = parsed;
  const cal = buildMonthlyCalendar(year, month);
  const days = cal.recommended.map((d) => `${d.day}日`).join("・");

  const title = `${year}年${month}月の引越しに向く日`;
  const description =
    cal.recommended.length > 0
      ? `${year}年${month}月で引越しに向くのは${days}。大安・天赦日・一粒万倍日と土用を突き合わせた一覧です。本命星ごとの吉方位も併記しています。`
      : `${year}年${month}月は、六曜と土用を突き合わせると引越しに向く日がありません。理由と、前後の月の候補を載せています。`;
  const canonical = `/calendar/${year}-${String(month).padStart(2, "0")}`;

  return {
    title,
    description,
    alternates: { canonical },
    /* 過ぎた月は日取りに使えない。頁は残し、索引だけ外す */
    ...(isPastCalendarMonth(year, month)
      ? { robots: { index: false, follow: true } }
      : {}),
    openGraph: pageOpenGraph(canonical, title, description, {
      type: "article",
    }),
  };
}

export default async function Page({
  params,
}: {
  params: Promise<{ month: string }>;
}) {
  const param = (await params).month;
  const yearOnly = parseYear(param);
  if (yearOnly !== null) {
    return <YearCalendarView cal={buildYearlyCalendar(yearOnly)} />;
  }
  const parsed = parseMonth(param);
  if (!parsed) notFound();
  const { year, month } = parsed;
  const cal = buildMonthlyCalendar(year, month);
  const slug = `${year}-${String(month).padStart(2, "0")}`;
  const note = calendarMonthNote(year, month);

  const upcoming = calendarMonths();
  const published = publishedCalendarMonths();
  const inUpcoming = upcoming.some((c) => c.year === year && c.month === month);
  // 入口と同じ 18 か月のチップ。窓の中の頁の文言は変えない。
  const all = upcoming;
  const seq = inUpcoming ? upcoming : published;
  const idx = seq.findIndex((c) => c.year === year && c.month === month);
  const prev = idx > 0 ? seq[idx - 1] : null;
  const next = idx >= 0 && idx < seq.length - 1 ? seq[idx + 1] : null;
  const slugOf = (c: { year: number; month: number }) =>
    `${c.year}-${String(c.month).padStart(2, "0")}`;

  return (
    <>
      <BreadcrumbJsonLd
        items={[
          { name: "引越しの日取りを選ぶ", path: "/calendar" },
          { name: `${year}年${month}月`, path: `/calendar/${slug}` },
        ]}
      />
      {/* 幅は全画面で 1700px に揃える（1/3 と同じ理由）。 */}
      <article className="max-w-[1700px] mx-auto px-5 py-12 bg-background text-ink">
        <nav className="text-xs text-ink-muted mb-6">
          <Link href="/calendar" className="hover:text-accent">
            引越しの日取りを選ぶ
          </Link>
          <span className="mx-2">/</span>
          <span>
            {year}年{month}月
          </span>
        </nav>

        <h1 className="text-3xl md:text-4xl font-bold font-serif tracking-tight leading-snug">
          {year}年{month}月の引越しに向く日
        </h1>

        {isPastCalendarMonth(year, month) && upcoming[0] && (
          <p className="mt-4 rounded-2xl border border-theme-border bg-theme-gold-soft px-4 py-3 text-xs leading-relaxed text-theme-gold">
            {year}年{month}
            月はすでに過ぎた月です。記録として残しています。これからの日取りは
            <Link
              href={`/calendar/${slugOf(upcoming[0])}`}
              className="underline hover:text-accent"
            >
              {upcoming[0].year}年{upcoming[0].month}月の暦
            </Link>
            から確かめてください。
          </p>
        )}

        <p className="mt-5 text-sm leading-relaxed text-ink">
          {cal.recommended.length > 0 ? (
            <>
              {year}年{month}月で引越しに向くのは
              <b>{cal.recommended.map((d) => `${d.day}日`).join("・")}</b>
              です。六曜で避けられる仏滅・赤口を外し、大安あるいは天赦日・一粒万倍日が重なる日を挙げています。天赦日・一粒万倍日の決まり方と、方位の凶を打ち消さない理由は
              <Link
                href="/blog/tensha-and-ichiryumanbai-for-moving-day"
                className="underline hover:text-accent"
              >
                天赦日・一粒万倍日は引越しの日取りにどう関係するのか
              </Link>
              に書いています。
            </>
          ) : (
            <>
              {year}年{month}
              月は、六曜と土用を突き合わせると、条件を満たす日がありませんでした。前後の月もあわせてご検討ください。
            </>
          )}
          {cal.doyou && (
            <>
              {" "}
              なお
              <b>
                {cal.doyou.start}から{cal.doyou.end}まで
              </b>
              は土用にあたります。土いじりや基礎に関わることは避けるとされ、間日を除いて候補から外しています。
            </>
          )}
        </p>

        {/* 中宮の星でその月の色合いが決まる。月ごとに必ず変わる情報なので、
            どの月を見ているのかが文章からも分かるようにする。 */}
        <p className="mt-4 text-sm leading-relaxed text-ink">
          この期間の中宮は<b>{STAR_NAMES[cal.centerStar]}</b>（
          {STAR_MEANINGS[cal.centerStar]?.keywords}
          ）です。中宮の星は、その月全体に乗る色合いを表すとされます。
          {STAR_MEANINGS[cal.centerStar]?.good}
        </p>

        {/* 月ごとに書き分けた説明。中宮・節入り・日取り・方位表から読んだ事実だけ。 */}
        {note ? (
          <p
            className="mt-4 text-sm leading-relaxed text-ink"
            data-calendar-month-note={slug}
          >
            {note}
          </p>
        ) : null}

        <section className="mt-10">
          <h2 className="text-xl font-bold font-serif border-b border-theme-border pb-2">
            引越しに向く日
          </h2>
          {cal.recommended.length > 0 ? (
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              {cal.recommended.map((d) => (
                <div
                  key={d.date}
                  className="rounded-2xl border border-theme-border bg-theme-good-soft p-4"
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-lg font-bold font-serif">
                      {month}月{d.day}日（{weekdayLabel(d.weekday)}）
                    </span>
                    <span className="text-xs font-bold text-theme-good">
                      {d.rokuyo}
                    </span>
                  </div>
                  {d.luckyLabels.length > 0 && (
                    <p className="mt-2 text-xs text-theme-good">
                      {d.luckyLabels.join("・")}
                    </p>
                  )}
                  {d.inDoyou && d.isMabi && (
                    <p className="mt-1 text-xs text-theme-good">
                      土用の期間ですが間日にあたるため、障りは無いとされます。
                    </p>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-4 text-sm text-ink-muted">
              この月に条件を満たす日はありません。
            </p>
          )}
        </section>

        <section className="mt-10">
          <h2 className="text-xl font-bold font-serif border-b border-theme-border pb-2">
            本命星ごとの吉方位（{cal.termStart}〜{cal.termEnd}）
          </h2>
          <p className="mt-4 text-xs leading-relaxed text-ink-muted">
            日取りが決まっても、向きが凶であれば意味がありません。九星気学の月は暦の1日ではなく
            <b>節入り</b>で替わるため、この月盤が効くのは
            <b>
              {cal.termStart}から{cal.termEnd}まで
            </b>
            です。中宮は
            {STAR_NAMES[cal.centerStar]}。
          </p>
          <div className="mt-5 overflow-x-auto">
            <table className="w-full min-w-[560px] text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-theme-border text-ink-muted">
                  <th className="py-2 pr-3 whitespace-nowrap">本命星</th>
                  <th className="py-2 pr-3 whitespace-nowrap">吉方位</th>
                  <th className="py-2 whitespace-nowrap">避けたい方位</th>
                </tr>
              </thead>
              <tbody>
                {cal.starDirections.map((s) => {
                  const href = houiMonthHref(year, s.star, month);
                  return (
                    <tr key={s.star} className="border-b border-theme-border">
                      <td className="py-2 pr-3 font-bold whitespace-nowrap">
                        {href ? (
                          <Link
                            prefetch={false}
                            href={href}
                            className="hover:text-accent hover:underline"
                          >
                            {s.starName}
                          </Link>
                        ) : (
                          s.starName
                        )}
                      </td>
                      <td className="py-2 pr-3 text-theme-good">
                        {directionListLabel(s.good)}
                      </td>
                      <td className="py-2 text-theme-bad">
                        {s.bad.map((b) => `${b.jp}（${b.label}）`).join("、") ||
                          "なし"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-xs text-ink-muted">
            本命星が分からないときは
            <Link href="/houi" className="text-accent hover:underline">
              生まれ年から引ける早見表
            </Link>
            をご覧ください。天中殺は生年月日ごとに決まるため、この表には含めていません。
          </p>
        </section>

        <section className="mt-10">
          <h2 className="text-xl font-bold font-serif border-b border-theme-border pb-2">
            {month}月の暦
          </h2>
          <p className="mt-3 text-xs text-ink-muted">{KANSHI_BASIS}</p>
          <ul className="mt-3 space-y-1 text-sm">
            {cal.solarTerms.map((term) => (
              <li key={term.name}>
                {term.name}：
                {term.atJst.replace("T", " ").replace("+09:00", " JST")}
                （計算値・{term.changesMonth ? "月の境界" : "中気"}）
              </li>
            ))}
          </ul>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[520px] text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-theme-border text-ink-muted">
                  <th className="py-2 pr-3 whitespace-nowrap">日</th>
                  <th className="py-2 pr-3 whitespace-nowrap">六曜</th>
                  <th className="py-2 pr-3 whitespace-nowrap">
                    干支（年／月／日・正午）
                  </th>
                  <th className="py-2 whitespace-nowrap">暦注</th>
                </tr>
              </thead>
              <tbody>
                {cal.days.map((d) => (
                  <tr
                    key={d.date}
                    className={`border-b border-theme-border ${
                      d.inDoyou && !d.isMabi ? "bg-theme-gold-soft" : ""
                    }`}
                  >
                    <td className="py-1.5 pr-3 whitespace-nowrap">
                      {d.day}日（{weekdayLabel(d.weekday)}）
                    </td>
                    <td className="py-1.5 pr-3 whitespace-nowrap">
                      {d.rokuyo}
                    </td>
                    <td className="py-1.5 pr-3 whitespace-nowrap">
                      {d.kanshi.year}／{d.kanshi.month}／{d.kanshi.day}
                    </td>
                    <td className="py-1.5 text-ink-muted">
                      {[
                        ...d.luckyLabels,
                        d.inDoyou ? (d.isMabi ? "土用（間日）" : "土用") : null,
                      ]
                        .filter(Boolean)
                        .join("・") || "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="mt-10 rounded-2xl border border-theme-border bg-theme-gold-soft p-5">
          <h2 className="text-sm font-bold text-theme-gold">
            自分の生年月日で確かめる
          </h2>
          <p className="mt-3 text-xs text-theme-gold leading-relaxed">
            このページは暦だけで決まる情報をまとめたものです。天中殺と本命殺は生年月日で変わり、方位は出発地から見た向きで決まります。日取りと方位を自分の条件で確かめるには、生年月日と現住地を入れてください。
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link
              href="/calendar"
              className="px-5 py-2.5 rounded-full bg-accent hover:brightness-110 text-on-accent font-bold text-xs"
            >
              生年月日を入れて吉日を出す
            </Link>
            <Link
              href="/relocation/arbitrage"
              className="px-5 py-2.5 rounded-full border border-theme-border bg-theme-surface text-theme-gold font-bold text-xs hover:border-accent"
            >
              方位から物件を探す
            </Link>
          </div>
        </section>

        <div className="mt-10">
          <AdBanner />
        </div>

        <TimingFactPanels year={year} month={month} />

        <section className="mt-10">
          <h2 className="text-xl font-bold font-serif border-b border-theme-border pb-2">
            ほかの月
          </h2>
          <div className="mt-4 flex flex-wrap gap-2">
            {all.map((c) => {
              const s = slugOf(c);
              const current = c.year === year && c.month === month;
              return (
                <Link
                  prefetch={false}
                  key={s}
                  href={`/calendar/${s}`}
                  className={`px-3 py-1.5 rounded-full border text-xs font-bold ${
                    current
                      ? "border-accent bg-theme-accent-soft text-accent"
                      : "border-theme-border bg-theme-surface text-ink hover:border-accent"
                  }`}
                >
                  {c.year}年{c.month}月
                </Link>
              );
            })}
          </div>
          {/* 年の一覧へ。対象外の年（頁が無い）にはリンクしない。 */}
          {parseYear(String(year)) !== null && (
            <p className="mt-4 text-xs text-ink-muted">
              1年ぶんの天赦日・一粒万倍日・土用は
              <Link
                href={`/calendar/${year}`}
                className="text-accent hover:underline"
              >
                {year}年の年間一覧
              </Link>
              にまとめています。
            </p>
          )}
          <div className="mt-5 flex justify-between text-xs">
            {prev ? (
              <Link
                href={`/calendar/${slugOf(prev)}`}
                className="text-accent hover:underline"
              >
                ← {prev.year}年{prev.month}月
              </Link>
            ) : (
              <span />
            )}
            {next && (
              <Link
                href={`/calendar/${slugOf(next)}`}
                className="text-accent hover:underline"
              >
                {next.year}年{next.month}月 →
              </Link>
            )}
          </div>
        </section>

        <ContentDisclaimer />
      </article>
    </>
  );
}
