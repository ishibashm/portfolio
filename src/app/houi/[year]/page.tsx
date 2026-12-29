import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  BreadcrumbJsonLd,
  FaqJsonLd,
  WebPageJsonLd,
} from "@/components/JsonLd";
import { ContentDisclaimer } from "@/components/houi/ContentDisclaimer";
import { PastYearNotice } from "@/components/houi/PastYearNotice";
import { MonthlyDirectionsLink } from "@/components/houi/MonthlyDirectionsLink";
import { HouiCalcRules } from "@/components/houi/HouiCalcRules";
import { movingMonthRows, risshunLabel } from "@/lib/houiYearStarMonths";
import {
  houiPublishedMonthYears,
  houiPublishedYears,
} from "@/lib/houiCanonicalPath";
import { isPublishedCalendarMonth } from "@/lib/calendarMonths";
import {
  HOUI_BREADCRUMB_LABEL,
  contentYears,
  getYearDirections,
  MONTHS,
  STARS,
  STAR_NAMES,
} from "@/lib/kigakuContent";
import { PREF_EDITORIAL } from "@/lib/prefEditorial";
import { prefNameByCode } from "@/lib/prefContent";
import { pageOpenGraph } from "@/lib/siteUrl";

export const dynamicParams = true;

// この頁の本文と構造化データを実際に見直した日。ビルド時刻にはしない。
const CONTENT_MODIFIED_ON = "2026-12-20";

/*
  2027年の引越しの方位とタイミングを本命星ごとにまとめた記事。九星名の無い
  「2027年 吉方位」の検索の多くはこの記事が受けているので、年まとめから導く。
  記事の無い年には出さない（404 へリンクしない）。
*/
const YEAR_MOVING_ARTICLES: Record<number, { href: string; title: string }> = {
  2027: {
    href: "/blog/spring-2027-moving-directions-by-star",
    title: "2027年春の引越し吉方位（本命星別の年盤・月盤）",
  },
};

export function generateStaticParams() {
  return contentYears().map((year) => ({ year: String(year) }));
}

function parse(params: { year: string }) {
  if (!/^\d{4}$/.test(params.year)) return null;
  const year = Number(params.year);
  return houiPublishedYears().includes(year) ? { year } : null;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ year: string }>;
}): Promise<Metadata> {
  const parsed = parse(await params);
  if (!parsed) return {};
  const { year } = parsed;
  const title = `${year}年 引越しの吉方位・凶方位｜本命星別一覧 | Cloud Palette`;
  const description = `${year}年の年盤の中宮星と、全員に共通する凶方位、本命星9つそれぞれの吉方位・凶方位がわかります。本命星別の詳しい判定や月ごとの方位を確認できる早見表です。方位の吉凶は占い上の目安です。`;
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: `/houi/${year}` },
    openGraph: pageOpenGraph(`/houi/${year}`, title, description, {
      type: "article",
      omitImages: true,
    }),
  };
}

export default async function Page({
  params,
}: {
  params: Promise<{ year: string }>;
}) {
  const parsed = parse(await params);
  if (!parsed) notFound();
  const { year } = parsed;
  const summaries = STARS.map((star) => {
    const moving = movingMonthRows(year, star);
    return {
      star,
      ...getYearDirections(year, star, "classical"),
      movingText: moving.length
        ? moving.map((row) => `${row.month}月（${row.bothText}）`).join("、")
        : "なし",
    };
  });
  const risshun = risshunLabel(year);
  // 引越しの多い 2〜3 月の日取り。公開中の月だけリンクする。
  const springCalendarMonths = [2, 3].filter((m) =>
    isPublishedCalendarMonth(year, m),
  );
  const movingArticle = YEAR_MOVING_ARTICLES[year];
  const hasMonths = houiPublishedMonthYears().includes(year);
  const commonBad = summaries[0].verdicts.filter(
    (verdict) =>
      verdict.kind === "bad" &&
      summaries.every((summary) =>
        summary.verdicts.some(
          (candidate) =>
            candidate.direction === verdict.direction &&
            candidate.kind === "bad",
        ),
      ),
  );
  const commonBadText = commonBad.length
    ? commonBad.map((verdict) => `${verdict.jp}（${verdict.label}）`).join("、")
    : "ありません";
  const directAnswer = `${year}年の吉方位は本命星ごとに異なります。年盤は中宮が${STAR_NAMES[summaries[0].centerStar]}で、全員に共通して凶となる方位は${commonBadText}です。方位の吉凶は占い上の目安です。`;
  const faq = [
    {
      question: `${year}年の吉方位は？`,
      answer: directAnswer,
    },
    {
      question: `${year}年の年盤の中宮星は？`,
      answer: `${year}年の年盤の中宮星は${STAR_NAMES[summaries[0].centerStar]}です。年盤は立春の瞬間に切り替わり、1月から立春までは前年の年盤を使います。`,
    },
    {
      question: `${year}年に全員が避けたい方位は？`,
      answer: commonBad.length
        ? `${year}年に9つの本命星すべてで凶となる方位は${commonBadText}です。本命星ごとに加わる凶方位もあるため、一覧で確認してください。占い上の目安です。`
        : `${year}年に9つの本命星すべてで共通して凶となる方位はありません。本命星ごとの凶方位は一覧で確認してください。占い上の目安です。`,
    },
    {
      question: `${year}年の吉方位はいつから使いますか？`,
      answer: `${year}年の年盤は、立春の${risshun}（日本時間・計算値）から使います。1月1日から立春の前までは${year - 1}年の年盤で判定します。`,
    },
    {
      question: "年の吉方位と月の吉方位、どちらを優先しますか？",
      answer:
        "引越しでは、年盤と月盤の両方で吉になる方位と月を選ぶ考え方が一般的です。本命星ごとの「年月とも吉の月」を一覧で確かめてください。考え方は流派によって異なり、占い上の目安です。",
    },
    {
      question: "方位の起点はどこから測りますか？",
      answer:
        "今住んでいる場所（出発地）から見た向きで、真北を基準に測ります。同じ引越し先でも、出発地が違えば方位が変わります。方位磁針の北（磁北）とは数度ずれるのでご注意ください。",
    },
  ];
  const adjacentYears = [year - 1, year + 1].filter((y) =>
    houiPublishedYears().includes(y),
  );

  return (
    <div className="min-h-screen bg-background text-ink text-ink font-sans">
      <BreadcrumbJsonLd
        items={[
          { name: HOUI_BREADCRUMB_LABEL, path: "/houi" },
          { name: `${year}年`, path: `/houi/${year}` },
        ]}
      />
      <WebPageJsonLd
        name={`${year}年の吉方位・凶方位と引越しのタイミング（本命星別）`}
        description={directAnswer}
        path={`/houi/${year}`}
        dateModified={CONTENT_MODIFIED_ON}
      />
      <FaqJsonLd items={faq} />
      <article className="max-w-[1700px] mx-auto px-5 py-12">
        <nav
          aria-label="パンくず"
          className="text-xs text-slate-500 dark:text-ink-muted mb-6"
        >
          <Link href="/houi" className="underline hover:text-ink">
            {HOUI_BREADCRUMB_LABEL}
          </Link>
          <span className="mx-2">/</span>
          <span>{year}年</span>
        </nav>
        <h1 className="text-3xl md:text-4xl font-bold font-serif leading-snug">
          {year}年の吉方位・凶方位と引越しのタイミング（本命星別）
        </h1>
        <PastYearNotice year={year} />
        <p
          data-testid="houi-year-answer"
          className="mt-5 text-sm font-bold leading-relaxed text-ink"
        >
          {directAnswer}
        </p>
        <p className="mt-3 text-sm leading-relaxed text-ink">
          一般的な九星気学にもとづく、本命星別の早見表です。年盤は立春の瞬間（
          {risshun}
          、日本時間・計算値）に切り替わります。1月から立春までは前年の年盤を使います。
        </p>
        {/*
          9 つの本命星 × 吉方位 × 引越しに向く月の早見表。下のカードと同じ計算で、
          ここは一目で比べる用。ul を使わない（カードの数を数える検査と混ざる）。
        */}
        <section
          aria-labelledby="houi-year-quick-heading"
          data-testid="houi-year-quick-table"
          className="mt-8"
        >
          <h2
            id="houi-year-quick-heading"
            className="text-xl font-bold font-serif border-b border-theme-border pb-2"
          >
            {year}年 本命星別の吉方位と引越しに向く月（早見表）
          </h2>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[480px] text-xs border-collapse">
              <caption className="sr-only">
                {year}年の本命星ごとの吉方位と、年盤と月盤の両方で吉になる月
              </caption>
              <thead>
                <tr className="bg-theme-subtle">
                  <th
                    scope="col"
                    className="border border-theme-border p-2 text-left font-bold whitespace-nowrap"
                  >
                    本命星
                  </th>
                  <th
                    scope="col"
                    className="border border-theme-border p-2 text-left font-bold whitespace-nowrap"
                  >
                    {year}年の吉方位
                  </th>
                  <th
                    scope="col"
                    className="border border-theme-border p-2 text-left font-bold"
                  >
                    引越しに向く月（年月とも吉の方位）
                  </th>
                </tr>
              </thead>
              <tbody>
                {summaries.map(({ star, verdicts, movingText }) => {
                  const good = verdicts.filter((v) => v.kind === "good");
                  return (
                    <tr key={star}>
                      <th
                        scope="row"
                        className="border border-theme-border p-2 text-left font-bold whitespace-nowrap"
                      >
                        <Link
                          href={`/houi/${year}/${star}`}
                          className="underline hover:text-slate-600 dark:hover:text-ink-muted"
                        >
                          {STAR_NAMES[star]}
                        </Link>
                      </th>
                      <td className="border border-theme-border p-2 text-theme-good whitespace-nowrap">
                        {good.length
                          ? good.map((v) => v.jp).join("・")
                          : "なし"}
                      </td>
                      <td className="border border-theme-border p-2">
                        {movingText}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-ink-muted">
            月は節入り（毎月5〜8日ごろ）から始まります。1月は前年（{year - 1}
            年）の年盤で判定しています。
          </p>
        </section>
        <section className="mt-10">
          <h2 className="text-xl font-bold font-serif border-b border-theme-border pb-2">
            本命星別の方位
          </h2>
          <p className="mt-4 text-sm text-ink">
            ご自身の本命星を選ぶと、詳しい判定と月ごとの要約を確認できます。算出方法による違いも各ページに載せています。
          </p>
          <ul className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {summaries.map(({ star, verdicts, movingText }) => {
              const good = verdicts.filter((v) => v.kind === "good");
              const bad = verdicts.filter((v) => v.kind === "bad");
              return (
                <li key={star} className="wg-card p-5">
                  <h3 className="font-bold font-serif">
                    <Link
                      href={`/houi/${year}/${star}`}
                      className="underline hover:text-slate-600 dark:hover:text-ink-muted"
                    >
                      {year}年 {STAR_NAMES[star]}
                    </Link>
                  </h3>
                  <p className="mt-3 text-sm text-emerald-900 dark:text-theme-good">
                    吉方位：
                    {good.length ? good.map((v) => v.jp).join("・") : "なし"}
                  </p>
                  <p className="mt-2 text-sm leading-relaxed text-rose-900 dark:text-theme-bad">
                    凶方位：
                    {bad.length
                      ? bad.map((v) => `${v.jp}（${v.label}）`).join("、")
                      : "なし"}
                  </p>
                  <p className="mt-2 text-sm leading-relaxed text-ink">
                    年月とも吉の月：{movingText}
                  </p>
                  {hasMonths && (
                    <details className="mt-4 text-xs text-slate-600 dark:text-ink-muted">
                      <summary className="cursor-pointer">
                        月別ページを開く
                      </summary>
                      <div className="mt-3 flex flex-wrap gap-3">
                        {MONTHS.map((month) => (
                          <Link
                            prefetch={false}
                            key={month}
                            href={`/houi/${year}/${star}/${month}`}
                            className="underline hover:text-ink"
                          >
                            {month}月
                          </Link>
                        ))}
                      </div>
                    </details>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
        {hasMonths && (
          <p className="mt-5 text-sm leading-relaxed text-ink">
            月別ページは各本命星の「月別ページを開く」から選べます。月盤は節入りで切り替わります。引越しなどを検討するときは、年盤と月盤の両方をご確認ください。いまの月盤を9星まとめて見るときは
            <MonthlyDirectionsLink className="underline hover:text-slate-600 dark:hover:text-ink-muted" />
            をご覧ください。
          </p>
        )}
        <section
          className="mt-10"
          aria-labelledby="houi-year-moving-heading"
          data-testid="houi-year-moving"
        >
          <h2
            id="houi-year-moving-heading"
            className="text-xl font-bold font-serif border-b border-theme-border pb-2"
          >
            {year}年の引越しの方位とタイミング
          </h2>
          <p className="mt-4 text-sm leading-relaxed text-ink">
            引越しは、年盤と月盤の両方で吉になる方位と月を選ぶのが一般的な考え方です。まず上の早見表でご自身の本命星の「引越しに向く月」を見て、その月の日取りと、生年月日で決まる天中殺を合わせて確かめてください。
          </p>
          <p className="mt-3 text-sm leading-relaxed text-ink">
            {movingArticle && (
              <>
                本命星ごとの春の動き方は
                <Link
                  href={movingArticle.href}
                  className="underline hover:text-slate-600 dark:hover:text-ink-muted"
                >
                  {movingArticle.title}
                </Link>
                、
              </>
            )}
            {springCalendarMonths.map((m) => (
              <span key={m}>
                <Link
                  prefetch={false}
                  href={`/calendar/${year}-${String(m).padStart(2, "0")}`}
                  className="underline hover:text-slate-600 dark:hover:text-ink-muted"
                >
                  {year}年{m}月の引越しに向く日
                </Link>
                、
              </span>
            ))}
            1年ぶんの天赦日・一粒万倍日・土用は
            <Link
              href={`/calendar/${year}`}
              className="underline hover:text-slate-600 dark:hover:text-ink-muted"
            >
              {year}年の年間一覧
            </Link>
            、天中殺の期間は
            <Link
              href="/houi/tenchusatsu"
              className="underline hover:text-slate-600 dark:hover:text-ink-muted"
            >
              天中殺の早見
            </Link>
            で確認できます。
          </p>
          <p className="mt-3 text-sm leading-relaxed text-ink">
            吉方位にある街の家賃相場と空き家率（総務省統計局「住宅・土地統計調査」）は、
            <Link
              href="/houi/area"
              className="underline hover:text-slate-600 dark:hover:text-ink-muted"
            >
              今の住まいから方位と家賃相場を調べる
            </Link>
            と
            <Link
              href="/houi/pref"
              className="underline hover:text-slate-600 dark:hover:text-ink-muted"
            >
              都道府県別の家賃相場と空き家率
            </Link>
            で比べられます。
          </p>
        </section>
        <section className="mt-10">
          <h2 className="text-xl font-bold font-serif border-b border-theme-border pb-2">
            この一覧の使い方
          </h2>
          <p className="mt-4 text-sm leading-relaxed text-ink">
            本命星の求め方と、年盤の見方は
            <Link
              href="/guide/honmei"
              className="underline hover:text-slate-600 dark:hover:text-ink-muted"
            >
              使い方ガイド（本命星と吉方位）
            </Link>
            にあります。全星を並べた早見表は
            <Link
              href="/houi"
              className="underline hover:text-slate-600 dark:hover:text-ink-muted"
            >
              引越しの方位
            </Link>
            、日取りの候補は
            <Link
              href="/calendar"
              className="underline hover:text-slate-600 dark:hover:text-ink-muted"
            >
              引越しの日取り
            </Link>
            、この年の天赦日・一粒万倍日・土用は
            <Link
              href={`/calendar/${year}`}
              className="underline hover:text-slate-600 dark:hover:text-ink-muted"
            >
              {year}年の年間一覧
            </Link>
            、天中殺の期間は
            <Link
              href="/houi/tenchusatsu"
              className="underline hover:text-slate-600 dark:hover:text-ink-muted"
            >
              天中殺の早見
            </Link>
            で確認できます。
          </p>
          <p className="mt-3 text-sm leading-relaxed text-ink">
            出発地から見た街と家賃の水準は、
            <Link
              href="/houi/area"
              className="underline hover:text-slate-600 dark:hover:text-ink-muted"
            >
              エリア別の一覧
            </Link>
            と
            <Link
              href="/houi/pref"
              className="underline hover:text-slate-600 dark:hover:text-ink-muted"
            >
              都道府県のまとめ
            </Link>
            にあります。判定の考え方の背景は
            <Link
              href="/blog/where-kigaku-and-houi-came-from"
              className="underline hover:text-slate-600 dark:hover:text-ink-muted"
            >
              九星気学と方位はどこから来たのか
            </Link>
            に、この道具が決めないことは
            <Link
              href="/blog/what-this-tool-can-and-cannot-decide"
              className="underline hover:text-slate-600 dark:hover:text-ink-muted"
            >
              何を決められて、何を決められないか
            </Link>
            と
            <Link
              href="/about"
              className="underline hover:text-slate-600 dark:hover:text-ink-muted"
            >
              このサイトについて
            </Link>
            に書いています。
          </p>
        </section>
        <nav
          aria-label="前後の年"
          className="mt-10 flex flex-wrap gap-5 text-sm"
        >
          {adjacentYears.map((y) => (
            <Link
              key={y}
              href={`/houi/${y}`}
              className="underline hover:text-slate-600 dark:hover:text-ink-muted"
            >
              {y}年の方位
            </Link>
          ))}
          <Link
            href="/houi"
            className="underline hover:text-slate-600 dark:hover:text-ink-muted"
          >
            {HOUI_BREADCRUMB_LABEL}に戻る
          </Link>
        </nav>
        {/*
          都道府県とエリアの入口への内部リンク。文中のリンクとは別に、
          47 都道府県の頁へ直接つなぐ一覧を置く（サーバーで描く静的なリンクだけ）。
        */}
        <section className="mt-10" aria-labelledby="area-links-heading">
          <h2
            id="area-links-heading"
            className="text-xl font-bold font-serif border-b border-theme-border pb-2"
          >
            {year}年の吉方位から引越し先を探す
          </h2>
          <p className="mt-4 text-sm leading-relaxed text-ink">
            <Link
              href="/houi/pref"
              className="underline hover:text-slate-600 dark:hover:text-ink-muted"
            >
              都道府県別の家賃相場と方位
            </Link>
            ・
            <Link
              href="/houi/area"
              className="underline hover:text-slate-600 dark:hover:text-ink-muted"
            >
              地域名から方位と家賃相場を調べる
            </Link>
          </p>
          {/* ul/li にしない。本命星のカードを数える検査（section ul > li）と混ざるため */}
          <p className="mt-3 flex flex-wrap gap-x-3 gap-y-2 text-sm">
            {Object.keys(PREF_EDITORIAL)
              .sort()
              .map((code) => {
                const name = prefNameByCode(code);
                if (!name) return null;
                return (
                  <Link
                    key={code}
                    prefetch={false}
                    href={`/houi/pref/${code}`}
                    className="underline hover:text-slate-600 dark:hover:text-ink-muted"
                  >
                    {name}
                  </Link>
                );
              })}
          </p>
        </section>
        <section className="mt-10" aria-labelledby="faq-heading">
          <h2
            id="faq-heading"
            className="text-xl font-bold font-serif border-b border-theme-border pb-2"
          >
            よくある質問
          </h2>
          <dl className="mt-5 space-y-5">
            {faq.map(({ question, answer }) => (
              <div key={question} className="wg-card p-5">
                <dt className="font-bold text-ink">{question}</dt>
                <dd className="mt-2 text-sm leading-relaxed text-ink">
                  {answer}
                </dd>
              </div>
            ))}
          </dl>
        </section>
        <HouiCalcRules year={year} modifiedOn={CONTENT_MODIFIED_ON} />
        <ContentDisclaimer />
      </article>
    </div>
  );
}
