import { RelocationStepNavigator } from "@/components/houi/RelocationStepNavigator";
import Link from "next/link";
import { CompassDial } from "@/components/motion/CompassDial";
import { ContentDisclaimer } from "@/components/houi/ContentDisclaimer";
import { PractitionerStrip } from "@/components/practitioners/PractitionerStrip";
import { DirectionEffects } from "@/components/houi/DirectionEffects";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import {
  HOUI_BREADCRUMB_LABEL,
  STAR_NAMES,
  STARS,
  contentYears,
  getYearDirections,
  getMonthDirections,
  monthContentYears,
  MONTHS,
} from "@/lib/kigakuContent";
import { AdBanner } from "@/components/ads/AdBanner";
import { AreaEntryLinks } from "@/components/houi/AreaEntryLinks";
import {
  BreadcrumbJsonLd,
  FaqJsonLd,
  WebPageJsonLd,
} from "@/components/JsonLd";
import { pageOpenGraph } from "@/lib/siteUrl";
import { OperatorByline } from "@/components/OperatorByline";
import { isCanonicalHouiSegment } from "@/lib/houiCanonicalPath";

/**
 * 「2026年 一白水星 吉方位」のような検索に直接応える静的ページ。
 *
 * ツールはどれも操作しないと結果が出ないため、検索エンジンには
 * 初期状態しか見えず、流入の入口が無かった。判定は既存エンジンから
 * そのまま引いているので、ここの記載とスキャナーの判定はずれない。
 */

/*
  一覧に無い params も、この頁の notFound() で 404 にする。

  以前は `dynamicParams = false` で経路の側に弾かせていた。**返る番号は
  どちらも 404 で同じ**（standalone のサーバーで実測）だが、false の側は
  弾くたびに Next が `NoFallbackError` を severity=ERROR で吐く。本番の
  エラーログは 24 時間で 23 件のうち **20 件がこれ**で、本物の異常が
  埋もれていた（2026-09-08 に閲覧権限を貰って判明）。

  parse() が知らない年・星を弾き、その場で notFound() を呼ぶ。DB も暦エンジンも引かないので、
  知らない URL を叩かれたときの仕事は false のときとほぼ変わらない。
  同じ作りの /blog/[slug] は元から true で、この記録が 1 件も無い。
*/
export const dynamicParams = true;

// このページの本文と構造化データを実際に見直した日。ビルド時刻にはしない。
const CONTENT_MODIFIED_ON = "2026-12-16";

export function generateStaticParams() {
  return contentYears().flatMap((year) =>
    STARS.map((star) => ({ year: String(year), star: String(star) })),
  );
}

function parse(params: { year: string; star: string }) {
  /*
    parseInt は "01" や "1abc" を 1 と読む。正規の断片以外はここでは
    404 にする。実在する頁へは middleware が 301 で送る。
  */
  if (
    !isCanonicalHouiSegment(params.year) ||
    !isCanonicalHouiSegment(params.star)
  ) {
    return null;
  }
  const year = Number(params.year);
  const star = Number(params.star);
  if (!contentYears().includes(year) || !STARS.includes(star)) return null;
  return { year, star };
}

function joinDirections(names: string[]): string {
  if (names.length === 2) return `${names[0]}と${names[1]}`;
  return names.join("・");
}

function yearStarDescription(year: number, name: string): string {
  return `${year}年の${name}の吉方位と避けたい方位（五黄殺・暗剣殺・歳破・本命殺）を、年盤と1〜12月の月盤一覧で比較できます。引越しや旅行の時期選びの早見表です（方位の吉凶は占い上の目安です）。`;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ year: string; star: string }>;
}): Promise<Metadata> {
  const parsed = parse(await params);
  if (!parsed) return {};
  const { year, star } = parsed;
  const name = STAR_NAMES[star];
  const title = `${year}年 ${name}の吉方位・凶方位｜月盤一覧と引越し時期 | Cloud Palette`;
  const description = yearStarDescription(year, name);

  return {
    title: { absolute: title },
    description,
    alternates: { canonical: `/houi/${year}/${star}` },
    openGraph: pageOpenGraph(`/houi/${year}/${star}`, title, description, {
      type: "article",
      omitImages: true,
    }),
  };
}

export default async function Page({
  params,
}: {
  params: Promise<{ year: string; star: string }>;
}) {
  const parsed = parse(await params);
  if (!parsed) notFound();
  const { year, star } = parsed;
  const name = STAR_NAMES[star];
  const { centerStar, verdicts } = getYearDirections(year, star, "classical");
  // このサイトのスキャナーは独自モデルにも切り替えられる。片方だけ載せると
  // 記事を読んでツールを触った人が別の答えを見ることになるので併記する。
  const physical = getYearDirections(year, star, "physical");

  const good = verdicts.filter((v) => v.kind === "good");
  const bad = verdicts.filter((v) => v.kind === "bad");
  const physGood = physical.verdicts.filter((v) => v.kind === "good");
  const physBad = physical.verdicts.filter((v) => v.kind === "bad");
  const systemsAgree =
    verdicts.map((v) => v.status).join() ===
    physical.verdicts.map((v) => v.status).join();

  const tone = {
    good: "bg-theme-good-soft border-theme-border text-theme-good",
    neutral: "bg-theme-subtle border-theme-border text-ink",
    bad: "bg-theme-bad-soft border-theme-border text-theme-bad",
  } as const;

  const path = `/houi/${year}/${star}`;
  const heading = `${year}年 ${name}の吉方位・凶方位【月別】`;
  const prevYearVerdicts = getYearDirections(
    year - 1,
    star,
    "classical",
  ).verdicts;
  const monthRows = MONTHS.map((month) => {
    const { verdicts: monthly } = getMonthDirections(
      year,
      month,
      star,
      "classical",
    );
    const monthlyGood = monthly.filter((v) => v.kind === "good");
    const monthlyBad = monthly.filter((v) => v.kind === "bad");
    const annual = month === 1 ? prevYearVerdicts : verdicts;
    const bothGood = monthlyGood.filter((v) =>
      annual.some((a) => a.direction === v.direction && a.kind === "good"),
    );
    return {
      month,
      monthlyGood,
      monthlyBad,
      bothGood,
      bothText: bothGood.length ? bothGood.map((v) => v.jp).join("・") : "—",
      goodText: monthlyGood.length
        ? monthlyGood.map((v) => v.jp).join("・")
        : "なし",
      badText: monthlyBad.length
        ? monthlyBad.map((v) => `${v.jp}（${v.label}）`).join("、")
        : "なし",
    };
  });
  const movingMonths = monthRows.filter((row) => row.bothGood.length > 0);
  /*
    FAQ の答えは本文と同じ計算（上の good / bad / monthRows）から作る。
    手書きの定数にすると、暦や判定を直したときに本文と食い違う。
    独自モデルと判定が割れる年・星（2027年の四緑木星など）では、
    片方だけ答えるとスキャナーで独自モデルを選んだ人が別の答えを見るので、
    本文の「算出方法による違い」と同じく併記する。
  */
  const physicalNote = systemsAgree
    ? ""
    : `なお、このサイトの独自モデル（中宮${STAR_NAMES[physical.centerStar]}）では吉方位が${physGood.length ? joinDirections(physGood.map((v) => v.jp)) : "なし"}となり、判定が一致しません。`;
  const faq = [
    {
      question: `${year}年の${name}の吉方位は？`,
      answer: `${
        good.length
          ? `一般的な九星気学（中宮${STAR_NAMES[centerStar]}）による判定では、${year}年の${name}の吉方位は${joinDirections(good.map((v) => v.jp))}です。`
          : `一般的な九星気学（中宮${STAR_NAMES[centerStar]}）による判定では、${year}年の${name}に吉方位にあたる方位はありません。`
      }${physicalNote}方位の吉凶は占い上の目安です。`,
    },
    {
      question: `${year}年に${name}が避けたい方位は？`,
      answer: bad.length
        ? `このページの判定で避けたい方位は${bad.map((v) => `${v.jp}（${v.label}）`).join("、")}です。一般的な九星気学による占い上の目安としてご覧ください。`
        : `このページの判定では、避けたい方位にあたる方位はありません。一般的な九星気学による占い上の目安としてご覧ください。`,
    },
    {
      question: `${year}年に${name}の引越しに向く月は？`,
      answer: movingMonths.length
        ? `年盤と月盤の両方で吉方位がある月は${movingMonths.map((row) => `${row.month}月`).join("・")}です。方位は表の「年月とも吉」で確認できます。時期選びは占い上の目安です。`
        : `年盤と月盤の両方で吉方位がある月はありません。月ごとの判定は表で確認し、時期選びは占い上の目安としてご覧ください。`,
    },
  ];

  /*
    前の年・次の年の同じ本命星。年別ページは contentYears() の年だけ作るので、
    その範囲の外（最初の年の前、最後の年の次）には出さない。吉方位は同じ
    getYearDirections から出す。
  */
  const adjacentYears = (
    [
      { year: year - 1, relation: "prev" },
      { year: year + 1, relation: "next" },
    ] as const
  )
    .filter((item) => contentYears().includes(item.year))
    .map((item) => {
      const adjacentGood = getYearDirections(
        item.year,
        star,
        "classical",
      ).verdicts.filter((v) => v.kind === "good");
      return {
        ...item,
        goodText: adjacentGood.length
          ? joinDirections(adjacentGood.map((v) => v.jp))
          : "なし",
      };
    });

  return (
    <div className="min-h-screen bg-background text-ink font-sans">
      {/*
        Article ではなく WebPage で申告する。Google の Article は
        ニュース・ブログ・スポーツ記事向けで、本命星ごとの吉凶の早見表は
        記事ではない（schema.org の WebPage は「ウェブページ」一般の型）。
      */}
      <WebPageJsonLd
        name={heading}
        description={yearStarDescription(year, name)}
        path={path}
        dateModified={CONTENT_MODIFIED_ON}
      />
      <FaqJsonLd items={faq} />
      <BreadcrumbJsonLd
        items={[
          { name: HOUI_BREADCRUMB_LABEL, path: "/houi" },
          { name: `${year}年`, path: `/houi/${year}` },
          { name: `${year}年 ${name}`, path },
        ]}
      />
      {/* 幅は全画面で 1700px に揃える（1/3 と同じ理由）。 */}
      <article className="max-w-[1700px] mx-auto px-5 py-12">
        <nav className="text-xs text-ink-muted mb-6">
          <Link href="/houi" className="hover:text-accent">
            {HOUI_BREADCRUMB_LABEL}
          </Link>
          <span className="mx-2">/</span>
          <Link href={`/houi/${year}`} className="hover:text-accent">
            {year}年
          </Link>
          <span className="mx-2">/</span>
          <span>
            {year}年 {name}
          </span>
        </nav>

        <h1 className="text-3xl md:text-4xl font-bold font-serif tracking-tight leading-snug">
          {heading}
        </h1>
        <OperatorByline className="mt-3 block text-sm text-ink-muted" />

        <p
          data-testid="houi-answer"
          className="mt-5 text-lg font-bold leading-relaxed text-ink"
        >
          {good.length > 0
            ? `${name}の${year}年の吉方位は${joinDirections(good.map((v) => v.jp))}です。`
            : `${name}の${year}年は、吉方位にあたる方位はありません。`}
          {bad.length > 0 && (
            <span className="block mt-1 text-sm font-normal text-ink">
              避けたい方位は
              {bad.map((v) => `${v.jp}（${v.label}）`).join("、")}です。
            </span>
          )}
        </p>

        <section aria-labelledby="houi-month-table-heading" className="mt-6">
          <h2
            id="houi-month-table-heading"
            className="text-xl font-bold font-serif border-b border-theme-border pb-2"
          >
            {year}年 {name}の月ごとの吉方位・凶方位（早見表）
          </h2>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[480px] text-xs border-collapse">
              <caption className="sr-only">
                {year}年 {name}の1月から12月までの月別吉方位・凶方位一覧
              </caption>
              <thead>
                <tr className="bg-theme-subtle">
                  <th
                    scope="col"
                    className="border border-theme-border p-2 text-left font-bold whitespace-nowrap"
                  >
                    月
                  </th>
                  <th
                    scope="col"
                    className="border border-theme-border p-2 text-left font-bold whitespace-nowrap"
                  >
                    年月とも吉
                  </th>
                  <th
                    scope="col"
                    className="border border-theme-border p-2 text-left font-bold whitespace-nowrap"
                  >
                    吉
                  </th>
                  <th
                    scope="col"
                    className="border border-theme-border p-2 text-left font-bold"
                  >
                    凶
                  </th>
                </tr>
              </thead>
              <tbody>
                {monthRows.map((row) => (
                  <tr
                    key={row.month}
                    className={
                      row.bothGood.length ? "bg-theme-good-soft" : undefined
                    }
                  >
                    <th
                      scope="row"
                      className="border border-theme-border p-2 text-left font-mono font-bold whitespace-nowrap"
                    >
                      {row.month}月
                    </th>
                    <td className="border border-theme-border p-2 font-bold text-theme-good whitespace-nowrap">
                      {row.bothText}
                    </td>
                    <td className="border border-theme-border p-2 text-theme-good whitespace-nowrap">
                      {row.goodText}
                    </td>
                    <td className="border border-theme-border p-2 text-theme-bad">
                      {row.badText}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {adjacentYears.length > 0 && (
          <nav
            aria-label="前の年・次の年の同じ本命星"
            data-testid="houi-adjacent-years"
            className="mt-4 flex flex-wrap gap-3 text-sm"
          >
            {adjacentYears.map((item) => (
              <Link
                key={item.year}
                prefetch={false}
                href={`/houi/${item.year}/${star}`}
                rel={item.relation === "prev" ? "prev" : "next"}
                className="rounded-full border border-theme-border bg-theme-surface px-4 py-2 font-bold text-accent hover:underline"
              >
                {item.relation === "prev" ? "← 前の年：" : "次の年："}
                {item.year}年の{name}の吉方位（{item.goodText}）
                {item.relation === "next" ? " →" : ""}
              </Link>
            ))}
          </nav>
        )}

        <p className="mt-5 text-sm leading-relaxed text-ink">
          {year}年の年盤は中宮が{STAR_NAMES[centerStar]}です。
          {name}の方にとって、この年の各方位の扱いは次のとおりです。
          {good.length > 0 ? (
            <>
              吉方位は<b>{good.map((v) => v.jp).join("・")}</b>、
            </>
          ) : (
            <>この年は吉方位に当たる方位がありません。</>
          )}
          避けるべき方位は
          <b>{bad.map((v) => `${v.jp}（${v.label}）`).join("、")}</b>
          です。
        </p>
        {good.length > 0 && (
          /* 金の針が 1 つめの吉方位を指す（飾り。意味は右の文と上の段落が持つ）。 */
          <div className="mt-5 flex items-center gap-4">
            <CompassDial
              needle={good[0].direction}
              marks={good.map((v) => v.direction)}
              labels
              className="h-28 w-28 shrink-0"
            />
            <p className="text-xs leading-relaxed text-ink-muted">
              金の針は{good[0].jp}を指しています。金の点が{year}
              年の吉方位（{good.map((v) => v.jp).join("・")}）です。
            </p>
          </div>
        )}
        <DirectionEffects
          verdicts={verdicts}
          periodLabel={`${year}年`}
          personalStar={star}
        />

        <section className="mt-10">
          <h2 className="text-xl font-bold font-serif border-b border-theme-border pb-2">
            方位ごとの判定
          </h2>
          <p className="mt-4 text-xs leading-relaxed text-ink-muted">
            五黄殺・暗剣殺は本命星に関係なく盤だけで決まり、立春で切り替わります。決まり方と年ごとの位置は
            <Link
              href="/blog/five-yellow-and-anken-satsu"
              className="underline hover:text-accent"
            >
              五黄殺と暗剣殺とはどの方位で、なぜ引越しで避けるとされるのか
            </Link>
            に書いています。
          </p>
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            {verdicts.map((v, i) => (
              <div
                key={v.direction}
                className={`motion-reveal rounded-2xl border p-4 ${tone[v.kind]}`}
                style={{ ["--i" as string]: i % 2 }}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-lg font-bold font-serif">{v.jp}</span>
                  <span className="text-xs font-bold">{v.label}</span>
                </div>
                <p className="text-xs mt-2 leading-relaxed opacity-90">
                  {v.note}
                </p>
                {v.star !== null && (
                  <p className="text-xs mt-2 opacity-70">
                    回座している星: {STAR_NAMES[v.star]}
                  </p>
                )}
              </div>
            ))}
          </div>
        </section>

        <section className="mt-10">
          <h2 className="text-xl font-bold font-serif border-b border-theme-border pb-2">
            月ごとの吉方位
          </h2>
          <p className="mt-4 text-sm leading-relaxed text-ink">
            引越しの方位は、年盤と月盤の両方が吉であることを条件にする考え方が一般的です。月ごとの判定は次から確認できます。
          </p>
          <p className="mt-2 text-xs text-ink-muted">
            各月は節入りから始まります。「年月とも吉」は同じ方位が年盤・月盤の両方で吉になる月です。1月の年盤は前年を使います。
          </p>
          <ul className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {monthRows.map(
              ({ month, bothGood, bothText, goodText, badText }) => (
                <li
                  key={month}
                  className={`wg-card p-4 ${bothGood.length ? "border-theme-border bg-theme-good-soft" : ""}`}
                >
                  <h3 className="font-mono text-sm font-bold">{month}月</h3>
                  {bothGood.length > 0 && (
                    <p className="mt-2 text-xs font-bold text-theme-good">
                      年月とも吉：{bothText}
                    </p>
                  )}
                  <p className="mt-2 text-xs text-theme-good">吉：{goodText}</p>
                  <p className="mt-1 text-xs leading-relaxed text-theme-bad">
                    凶：{badText}
                  </p>
                </li>
              ),
            )}
          </ul>
          {monthContentYears().includes(year) && (
            <details className="mt-4">
              <summary className="cursor-pointer select-none text-xs font-bold text-ink-muted hover:text-ink">
                月を選んで開く（1月〜12月）
              </summary>
              <div className="mt-3 flex flex-wrap gap-2">
                {MONTHS.map((m) => (
                  <Link
                    prefetch={false}
                    key={m}
                    href={`/houi/${year}/${star}/${m}`}
                    className="px-3 py-1.5 rounded-full border border-theme-border bg-theme-surface text-xs font-semibold hover:border-accent"
                  >
                    {m}月
                  </Link>
                ))}
              </div>
            </details>
          )}
        </section>

        <section className="mt-10 rounded-2xl border border-theme-border bg-theme-gold-soft p-5">
          <h2 className="text-sm font-bold text-theme-gold">
            この表だけで引越し先を決められない理由
          </h2>
          <ul className="mt-3 text-xs text-theme-gold leading-relaxed list-disc pl-5 space-y-1.5">
            <li>
              年盤で吉でも、月によっては凶方位になります。実際の移転では
              <b>年盤と月盤の両方</b>を確認してください。
            </li>
            <li>
              <b>天中殺</b>
              は生年月日ごとに異なり、本命星では決まりません。その期間は方位に関係なく移転を避けるという考え方があります。
            </li>
            <li>
              方位は<b>今住んでいる場所から見た向き</b>
              で決まります。同じ物件でも出発地が違えば方位が変わります。
            </li>
            <li>
              九星気学の一年は<b>立春の瞬間</b>
              で切り替わります（2月3日〜4日ごろ。時刻は年ごとに違います）。1月生まれ・2月上旬生まれの方は前年の星になることがあります。
              <b>立春の日に生まれた方は、生まれた時刻で分かれます。</b>
            </li>
          </ul>
          <Link
            href="/relocation/arbitrage"
            className="mt-4 inline-flex px-5 py-2.5 rounded-full bg-accent hover:brightness-110 text-on-accent font-bold text-xs"
          >
            出発地と生年月日を入れて実際の物件で確認する
          </Link>
        </section>

        <RelocationStepNavigator year={year} star={star} />

        <AreaEntryLinks heading="吉方位に何があるかを見る" />

        <PractitionerStrip />

        <div className="mt-10">
          <AdBanner />
        </div>

        <section className="mt-10">
          <h2 className="text-xl font-bold font-serif border-b border-theme-border pb-2">
            ほかの本命星
          </h2>
          <div className="mt-4 flex flex-wrap gap-2">
            {STARS.filter((s) => s !== star).map((s) => (
              <Link
                prefetch={false}
                key={s}
                href={`/houi/${year}/${s}`}
                className="px-3 py-1.5 rounded-full border border-theme-border bg-theme-surface text-xs font-semibold hover:border-accent"
              >
                {STAR_NAMES[s]}
              </Link>
            ))}
          </div>

          <h2 className="text-xl font-bold font-serif border-b border-theme-border pb-2 mt-8">
            ほかの年
          </h2>
          <div className="mt-4 flex flex-wrap gap-2">
            {contentYears()
              .filter((y) => y !== year)
              .map((y) => (
                <Link
                  prefetch={false}
                  key={y}
                  href={`/houi/${y}/${star}`}
                  className="px-3 py-1.5 rounded-full border border-theme-border bg-theme-surface text-xs font-semibold hover:border-accent"
                >
                  {y}年の{name}
                </Link>
              ))}
          </div>
        </section>

        <details className="wg-card mt-10 p-5">
          <summary className="cursor-pointer text-sm font-bold font-serif text-accent">
            算出方法による違い（古典 vs 物理モデル）
          </summary>
          <p className="mt-4 text-sm leading-relaxed text-ink">
            上の表は一般的な九星気学（{STAR_NAMES[centerStar]}
            中宮）による判定です。このサイトのスキャナーには、木星の黄経から星を求める独自モデルも用意しており、設定で切り替えられます。同じ
            {year}年でも中宮が
            {STAR_NAMES[physical.centerStar]}になるため、判定が変わります。
          </p>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-theme-subtle">
                  <th className="border border-theme-border p-2 text-left font-bold">
                    算出方法
                  </th>
                  <th className="border border-theme-border p-2 text-left font-bold">
                    中宮
                  </th>
                  <th className="border border-theme-border p-2 text-left font-bold">
                    吉方位
                  </th>
                  <th className="border border-theme-border p-2 text-left font-bold">
                    避けるべき方位
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="border border-theme-border p-2 font-semibold">
                    一般的な九星気学
                  </td>
                  <td className="border border-theme-border p-2">
                    {STAR_NAMES[centerStar]}
                  </td>
                  <td className="border border-theme-border p-2">
                    {good.length ? good.map((v) => v.jp).join("・") : "なし"}
                  </td>
                  <td className="border border-theme-border p-2">
                    {bad.map((v) => `${v.jp}（${v.label}）`).join("、")}
                  </td>
                </tr>
                <tr>
                  <td className="border border-theme-border p-2 font-semibold">
                    本サイト独自モデル
                  </td>
                  <td className="border border-theme-border p-2">
                    {STAR_NAMES[physical.centerStar]}
                  </td>
                  <td className="border border-theme-border p-2">
                    {physGood.length
                      ? physGood.map((v) => v.jp).join("・")
                      : "なし"}
                  </td>
                  <td className="border border-theme-border p-2">
                    {physBad.map((v) => `${v.jp}（${v.label}）`).join("、")}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-xs text-ink-muted leading-relaxed">
            {systemsAgree
              ? "この年・この本命星では、どちらの算出方法でも同じ判定になります。"
              : "この年・この本命星では判定が一致しません。"}
            独自モデルは木星の公転周期（約11.86年）にもとづくため、
            9年周期の一般的な九星気学とは星の巡り方が異なります。一般的な資料と照らし合わせる場合は上段を、スキャナーで独自モデルを選ぶ場合は下段をご覧ください。
          </p>
        </details>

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

        <ContentDisclaimer />
      </article>
    </div>
  );
}
