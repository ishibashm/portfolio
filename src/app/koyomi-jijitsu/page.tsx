import type { Metadata } from "next";
import Link from "next/link";
import { pageOpenGraph } from "@/lib/siteUrl";
import {
  ASTRO_FACT_RANGE,
  astroFactsForYear,
  isAstroFactYearCovered,
  type AstroFactKind,
  type AstroFactRow,
} from "@/lib/timing/astroFacts";
import {
  ASTRO_INTERPRETATION_ORDER,
  ASTRO_NON_INTERFERENCE_NOTE,
} from "@/lib/timing/astroInterpretations";
import { FACT_BADGE_CLASS, FACT_FRAME_CLASS } from "@/lib/timing/factLabels";
import {
  socialDatedRowsForYear,
  type SocialDatedRow,
} from "@/lib/timing/socialCalendar";
import {
  calendarMonthSlug,
  publishedCalendarMonths,
} from "@/lib/calendarMonths";
import { FactLabelBadge } from "@/components/timing/FactLabelBadge";
import {
  ASTRO_KIND_LABEL,
  AstroInterpretationDetails,
  AstroSourceNotes,
} from "@/components/timing/AstroFactPanel";
import {
  DisasterPrimaryInfoCard,
  CpiRuleNote,
  SocialDatedListItem,
  SocialLinkRowsBlock,
} from "@/components/timing/SocialCalendarPanel";

const PAGE_TITLE = "年間の事実カレンダー（天文の事実・公表日程）";
const PAGE_DESCRIPTION =
  "惑星逆行・日食・月食・黄経の入りといった計算で日時が決まる天文の出来事と、消費者物価指数や地価公示などの公表日程を1年ぶんで見渡せるカレンダーです。判定や点数はありません。";

export const metadata: Metadata = {
  title: PAGE_TITLE,
  description: PAGE_DESCRIPTION,
  alternates: { canonical: "/koyomi-jijitsu" },
  openGraph: pageOpenGraph("/koyomi-jijitsu", PAGE_TITLE, PAGE_DESCRIPTION),
};

type TabKey = "astro" | "social";
type KindFilter = "all" | AstroFactKind;

const YEARS: readonly number[] = Array.from(
  { length: ASTRO_FACT_RANGE.toYear - ASTRO_FACT_RANGE.fromYear + 1 },
  (_, i) => ASTRO_FACT_RANGE.fromYear + i,
);

const MONTHS: readonly number[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

const KIND_FILTER_OPTIONS: readonly { value: KindFilter; label: string }[] = [
  { value: "all", label: "すべて" },
  { value: "retrograde", label: "惑星逆行" },
  { value: "eclipse", label: "日食・月食" },
  { value: "ingress", label: "黄経の入り" },
];

function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function jstCurrentYear(): number {
  const jstYear = new Date(Date.now() + 9 * 60 * 60 * 1000).getUTCFullYear();
  if (jstYear < ASTRO_FACT_RANGE.fromYear) return ASTRO_FACT_RANGE.fromYear;
  if (jstYear > ASTRO_FACT_RANGE.toYear) return ASTRO_FACT_RANGE.toYear;
  return jstYear;
}

function parseYear(raw: string | undefined, fallback: number): number {
  if (!raw || !/^\d{4}$/.test(raw)) return fallback;
  const n = Number(raw);
  return isAstroFactYearCovered(n) ? n : fallback;
}

function parseTab(raw: string | undefined): TabKey {
  return raw === "social" ? "social" : "astro";
}

function parseKind(raw: string | undefined): KindFilter {
  if (raw === "retrograde" || raw === "eclipse" || raw === "ingress") {
    return raw;
  }
  return "all";
}

function buildHref(
  opts: {
    year: number;
    tab: TabKey;
    kind: KindFilter;
    outer: boolean;
  },
  defaultYear: number,
): string {
  const params = new URLSearchParams();
  if (opts.year !== defaultYear) params.set("year", String(opts.year));
  if (opts.tab !== "astro") params.set("tab", opts.tab);
  if (opts.tab === "astro") {
    if (opts.kind !== "all") params.set("kind", opts.kind);
    if (opts.outer) params.set("outer", "1");
  }
  const qs = params.toString();
  return qs ? `/koyomi-jijitsu?${qs}` : "/koyomi-jijitsu";
}

export default async function KoyomiJijitsuPage({
  searchParams,
}: {
  searchParams: Promise<{
    year?: string | string[];
    tab?: string | string[];
    kind?: string | string[];
    outer?: string | string[];
  }>;
}) {
  const sp = await searchParams;
  const defaultYear = jstCurrentYear();
  const year = parseYear(firstParam(sp.year), defaultYear);
  const tab = parseTab(firstParam(sp.tab));
  const kind = tab === "astro" ? parseKind(firstParam(sp.kind)) : "all";
  const outer = tab === "astro" && firstParam(sp.outer) === "1";

  const publishedSet = new Set(
    publishedCalendarMonths().map((c) => calendarMonthSlug(c)),
  );

  const prevYear = year > ASTRO_FACT_RANGE.fromYear ? year - 1 : null;
  const nextYear = year < ASTRO_FACT_RANGE.toYear ? year + 1 : null;

  const astroByMonth = new Map<number, AstroFactRow[]>();
  const socialByMonth = new Map<number, SocialDatedRow[]>();
  for (const m of MONTHS) {
    astroByMonth.set(m, []);
    socialByMonth.set(m, []);
  }

  if (tab === "astro") {
    const rows = astroFactsForYear(year).filter((row) => {
      if (!outer && row.tier === "outer") return false;
      if (kind !== "all" && row.kind !== kind) return false;
      return true;
    });
    for (const row of rows) {
      const m = Number(row.dateJst.slice(5, 7));
      astroByMonth.get(m)?.push(row);
    }
  } else {
    const rows = socialDatedRowsForYear(year);
    for (const row of rows) {
      const m = Number(row.date.slice(5, 7));
      socialByMonth.get(m)?.push(row);
    }
  }

  return (
    <main className="min-h-screen bg-background text-ink">
      <article className="mx-auto max-w-[1700px] px-5 py-12 space-y-8">
        <nav aria-label="パンくず" className="text-sm text-ink-muted">
          <Link href="/" prefetch={false} className="hover:underline">
            ホーム
          </Link>
          <span aria-hidden="true"> / </span>
          <span aria-current="page">年間の事実カレンダー</span>
        </nav>

        <header className="space-y-3">
          <h1 className="text-2xl font-bold font-serif sm:text-3xl">
            {PAGE_TITLE}
          </h1>
          <p className="max-w-[70ch] text-sm leading-relaxed text-ink">
            1年を通して、計算で日時が決まる天文の出来事と、世の中の公表日程を眺めるページです。二つは混ぜずに、タブで分けています。判定や点数はありません。
          </p>
        </header>

        <section
          aria-label="年と表示の切り替え"
          className="rounded-2xl border border-theme-border bg-theme-surface p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-ink-muted mr-1">年</span>
            {prevYear !== null && (
              <Link
                href={buildHref(
                  { year: prevYear, tab, kind, outer },
                  defaultYear,
                )}
                prefetch={false}
                className="rounded-full border border-theme-border bg-theme-surface px-3 py-1 text-xs font-bold text-ink hover:border-accent"
              >
                ← {prevYear}年
              </Link>
            )}
            {YEARS.map((y) => {
              const active = y === year;
              return (
                <Link
                  key={y}
                  href={buildHref({ year: y, tab, kind, outer }, defaultYear)}
                  prefetch={false}
                  aria-current={active ? "page" : undefined}
                  className={`rounded-full border px-3 py-1 text-xs font-bold ${
                    active
                      ? "border-accent bg-theme-gold-soft text-accent"
                      : "border-theme-border bg-theme-surface text-ink hover:border-accent"
                  }`}
                >
                  {y}年
                </Link>
              );
            })}
            {nextYear !== null && (
              <Link
                href={buildHref(
                  { year: nextYear, tab, kind, outer },
                  defaultYear,
                )}
                prefetch={false}
                className="rounded-full border border-theme-border bg-theme-surface px-3 py-1 text-xs font-bold text-ink hover:border-accent"
              >
                {nextYear}年 →
              </Link>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-ink-muted mr-1">表示</span>
            <Link
              href={buildHref({ year, tab: "astro", kind, outer }, defaultYear)}
              prefetch={false}
              aria-current={tab === "astro" ? "page" : undefined}
              className={`rounded-full border px-4 py-1.5 text-xs font-bold ${
                tab === "astro"
                  ? "border-accent bg-theme-gold-soft text-accent"
                  : "border-theme-border bg-theme-surface text-ink hover:border-accent"
              }`}
            >
              天文の事実
            </Link>
            <Link
              href={buildHref(
                { year, tab: "social", kind: "all", outer: false },
                defaultYear,
              )}
              prefetch={false}
              aria-current={tab === "social" ? "page" : undefined}
              className={`rounded-full border px-4 py-1.5 text-xs font-bold ${
                tab === "social"
                  ? "border-accent bg-theme-gold-soft text-accent"
                  : "border-theme-border bg-theme-surface text-ink hover:border-accent"
              }`}
            >
              社会・住宅の公表日程
            </Link>
          </div>

          {tab === "astro" && (
            <div className="flex flex-wrap items-center gap-2 border-t border-theme-border/60 pt-3">
              <span className="text-xs font-bold text-ink-muted mr-1">
                種別
              </span>
              {KIND_FILTER_OPTIONS.map((opt) => {
                const active = kind === opt.value;
                return (
                  <Link
                    key={opt.value}
                    href={buildHref(
                      { year, tab: "astro", kind: opt.value, outer },
                      defaultYear,
                    )}
                    prefetch={false}
                    aria-current={active ? "page" : undefined}
                    className={`rounded-full border px-3 py-1 text-xs font-bold ${
                      active
                        ? "border-accent bg-theme-gold-soft text-accent"
                        : "border-theme-border bg-theme-surface text-ink hover:border-accent"
                    }`}
                  >
                    {opt.label}
                  </Link>
                );
              })}
              <Link
                href={buildHref(
                  { year, tab: "astro", kind, outer: !outer },
                  defaultYear,
                )}
                prefetch={false}
                className="ml-auto rounded-full border border-theme-border bg-theme-surface px-3 py-1 text-xs font-bold text-accent hover:border-accent"
              >
                {outer ? "外惑星を隠す" : "外惑星を表示"}
              </Link>
            </div>
          )}
        </section>

        {tab === "astro" ? (
          <section className="space-y-6">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-bold font-serif text-ink">
                {year}年 天文の事実
              </h2>
              <FactLabelBadge label="astro" />
            </div>

            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {MONTHS.map((m) => {
                const rows = astroByMonth.get(m) ?? [];
                const slug = `${year}-${String(m).padStart(2, "0")}`;
                const hasMonthPage = publishedSet.has(slug);
                return (
                  <section
                    key={m}
                    className={`rounded-xl p-4 space-y-2.5 ${FACT_FRAME_CLASS.astro}`}
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <h3 className="text-base font-bold font-serif">{m}月</h3>
                      {hasMonthPage && (
                        <Link
                          href={`/calendar/${slug}`}
                          prefetch={false}
                          className="text-xs font-bold text-accent underline hover:opacity-80"
                        >
                          この月の日取り
                        </Link>
                      )}
                    </div>
                    {rows.length === 0 ? (
                      <p className="text-xs leading-relaxed opacity-80">
                        この月は対象の出来事がありません。
                      </p>
                    ) : (
                      <ul className="space-y-2">
                        {rows.map((row) => (
                          <li
                            key={row.id}
                            className="space-y-0.5 border-b border-theme-border/50 pb-2 last:border-b-0 last:pb-0"
                          >
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-bold ${FACT_BADGE_CLASS.official}`}
                              >
                                {ASTRO_KIND_LABEL[row.kind]}
                              </span>
                              <span className="text-xs font-bold text-ink">
                                {row.title}
                              </span>
                            </div>
                            <p className="text-xs leading-relaxed text-ink-muted">
                              {row.detail}
                            </p>
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                );
              })}
            </div>

            <div className="rounded-2xl border border-theme-border bg-theme-surface p-5 space-y-4">
              <AstroSourceNotes />
              <AstroInterpretationDetails keys={ASTRO_INTERPRETATION_ORDER} />
              <p className="text-xs text-ink-muted">
                {ASTRO_NON_INTERFERENCE_NOTE}
              </p>
            </div>
          </section>
        ) : (
          <section className="space-y-6">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-bold font-serif text-ink">
                {year}年 社会・住宅の公表日程
              </h2>
              <FactLabelBadge label="official" />
            </div>

            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {MONTHS.map((m) => {
                const rows = socialByMonth.get(m) ?? [];
                return (
                  <section
                    key={m}
                    className={`rounded-xl p-4 space-y-2.5 ${FACT_FRAME_CLASS.official}`}
                  >
                    <h3 className="text-base font-bold font-serif">{m}月</h3>
                    {rows.length === 0 ? (
                      <p className="text-xs leading-relaxed opacity-80">
                        この月の公表日程はありません。
                      </p>
                    ) : (
                      <ul className="space-y-2.5">
                        {rows.map((row) => (
                          <SocialDatedListItem key={row.id} row={row} />
                        ))}
                      </ul>
                    )}
                  </section>
                );
              })}
            </div>
            <CpiRuleNote />

            <div className="grid gap-6 lg:grid-cols-2">
              <div className={`rounded-xl p-4 ${FACT_FRAME_CLASS.official}`}>
                <SocialLinkRowsBlock />
              </div>
              <DisasterPrimaryInfoCard />
            </div>
          </section>
        )}

        <footer className="flex flex-wrap gap-x-6 gap-y-2 border-t border-theme-border pt-6 text-xs text-ink-muted">
          <Link
            href="/rekishi"
            prefetch={false}
            className="text-accent underline hover:opacity-80"
          >
            意思決定の歴史観点（参考ライブラリ）を見る
          </Link>
          <Link
            href="/calendar"
            prefetch={false}
            className="text-accent underline hover:opacity-80"
          >
            引越しの日取りを選ぶ（/calendar）へ戻る
          </Link>
        </footer>
      </article>
    </main>
  );
}
