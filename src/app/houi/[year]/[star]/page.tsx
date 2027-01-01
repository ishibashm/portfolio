import { RelocationStepNavigator } from "@/components/houi/RelocationStepNavigator";
import Link from "next/link";
import { CompassDial } from "@/components/motion/CompassDial";
import { ContentDisclaimer } from "@/components/houi/ContentDisclaimer";
import { PastYearNotice } from "@/components/houi/PastYearNotice";
import { DirectionEffects } from "@/components/houi/DirectionEffects";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import {
  HOUI_BREADCRUMB_LABEL,
  STAR_NAMES,
  STARS,
  contentYears,
  getYearDirections,
  MONTHS,
  kigakuMonthRange,
  formatDate,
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
import {
  houiPublishedMonthYears,
  houiPublishedYears,
  isCanonicalHouiSegment,
} from "@/lib/houiCanonicalPath";
import { risshunLabel, yearStarMonthRows } from "@/lib/houiYearStarMonths";
import { isPublishedCalendarMonth } from "@/lib/calendarMonths";
import { HouiCalcRules } from "@/components/houi/HouiCalcRules";
import { YearBoardChange } from "@/components/houi/YearBoardChange";
import { MovingQuotePrSlot } from "@/components/houi/MovingQuotePrSlot";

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
const CONTENT_MODIFIED_ON = "2027-01-01";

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
  if (!houiPublishedYears().includes(year) || !STARS.includes(star))
    return null;
  return { year, star };
}

function joinDirections(names: string[]): string {
  if (names.length === 2) return `${names[0]}と${names[1]}`;
  return names.join("・");
}

/*
  タイトル・説明文・H1 を据え置く頁（2026-12-20）。

  2027年四緑木星（検索順位が下がり気味）と2028年七赤金星（表示回数が最も多い）は、
  型を変えると順位が動く恐れがある。ほかの 16 頁で新しい型を試し、結果を見てから
  利用者が判断する（ブリーフの提案どおり、この 2 頁は後回し）。
*/
const HEADLINE_FROZEN = new Set(["2027/4", "2028/7"]);

function isHeadlineFrozen(year: number, star: number): boolean {
  return HEADLINE_FROZEN.has(`${year}/${star}`);
}

function legacyYearStarDescription(year: number, name: string): string {
  return `${year}年の${name}の吉方位と避けたい方位（五黄殺・暗剣殺・歳破・本命殺）を、年盤と1〜12月の月盤一覧で比較できます。引越しや旅行の時期選びの早見表です（方位の吉凶は占い上の目安です）。`;
}

/**
 * 説明文の上限。検索結果で切られにくい長さに収める。既存の検査
 * （prBLabelsMetadata の 80〜110 文字）に合わせて 110 文字にしている。
 */
export const YEAR_STAR_DESCRIPTION_MAX = 110;

/**
 * 説明文。方位の中身はそのページの判定（一般的な九星気学）から作る。
 * 凶方位が多くて長くなる星は、殺の名前を外し、それでも長ければ方位を省く。
 */
function yearStarDescription(year: number, star: number): string {
  const name = STAR_NAMES[star];
  if (isHeadlineFrozen(year, star)) {
    return legacyYearStarDescription(year, name);
  }
  const { verdicts } = getYearDirections(year, star, "classical");
  const good = verdicts.filter((v) => v.kind === "good");
  const bad = verdicts.filter((v) => v.kind === "bad");
  const tail =
    "月別の早見表、年盤と月盤がそろう引越しの月、吉方位の街と家賃の調べ方をまとめています。";
  const goodText = good.length
    ? `${name}の${year}年の吉方位は${good.map((v) => v.jp).join("・")}`
    : `${name}の${year}年は吉方位にあたる方位がなく`;
  const candidates = [
    `${goodText}、避けたい方位は${bad.map((v) => `${v.jp}（${v.label}）`).join("・")}です。${tail}`,
    `${goodText}、避けたい方位は${bad.map((v) => v.jp).join("・")}です。${tail}`,
    `${goodText}です。${tail}`,
  ];
  return (
    candidates.find((c) => c.length <= YEAR_STAR_DESCRIPTION_MAX) ??
    candidates[candidates.length - 1]
  );
}

function yearStarTitle(year: number, star: number): string {
  const name = STAR_NAMES[star];
  return isHeadlineFrozen(year, star)
    ? `${year}年 ${name}の吉方位・凶方位｜月盤一覧と引越し時期 | Cloud Palette`
    : `${year}年 ${name}の吉方位・凶方位｜月別の早見表と引越しのタイミング | Cloud Palette`;
}

function yearStarHeading(year: number, star: number): string {
  const name = STAR_NAMES[star];
  return isHeadlineFrozen(year, star)
    ? `${year}年 ${name}の吉方位・凶方位【月別】`
    : `${year}年 ${name}の吉方位・凶方位と引越しのタイミング【月別】`;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ year: string; star: string }>;
}): Promise<Metadata> {
  const parsed = parse(await params);
  if (!parsed) return {};
  const { year, star } = parsed;
  const title = yearStarTitle(year, star);
  const description = yearStarDescription(year, star);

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
  const heading = yearStarHeading(year, star);
  const monthRows = yearStarMonthRows(year, star);
  const movingMonths = monthRows.filter((row) => row.bothGood.length > 0);
  // 「引越しに向く月と方位」の表。期間は節入りで区切った月盤の効く範囲。
  const movingMonthDetails = movingMonths.map((row) => {
    const range = kigakuMonthRange(year, row.month);
    const mm = String(row.month).padStart(2, "0");
    return {
      ...row,
      period: `${formatDate(range.start)}〜${formatDate(range.end)}`,
      calendarHref: isPublishedCalendarMonth(year, row.month)
        ? `/calendar/${year}-${mm}`
        : null,
    };
  });
  const movingMonthsText = movingMonths.length
    ? movingMonths.map((row) => `${row.month}月（${row.bothText}）`).join("、")
    : "なし";
  const risshun = risshunLabel(year);
  /*
    FAQ の答えは本文と同じ計算（上の good / bad / monthRows）から作る。
    手書きの定数にすると、暦や判定を直したときに本文と食い違う。
    独自モデルと判定が割れる年・星（2027年の四緑木星など）でも、FAQ には
    頁の表と同じ一般的な九星気学の答えを 1 つだけ書く（2026-12-20）。
    以前は独自モデルの吉方位を FAQ に併記していたが、FAQPage と AI の回答に
    「答えが 2 つある」と読まれ、読者も迷う（監査 P1-6）。独自モデルの値は
    頁の下の「算出方法による違い」に残し、FAQ からはそこへ案内するだけにする。
  */
  const physicalNote = systemsAgree
    ? ""
    : "スキャナーで独自モデルを選んだときの違いは、このページの「算出方法による違い」に載せています。";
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
    {
      question: `${year}年の吉方位はいつから使いますか？`,
      answer: `${year}年の年盤は、立春の${risshun}（日本時間・計算値）から使います。1月1日から立春の前までは${year - 1}年の年盤で判定します。`,
    },
    {
      question: "年の吉方位と月の吉方位、どちらを優先しますか？",
      answer:
        "引越しでは、年盤と月盤の両方で吉になる方位と月を選ぶ考え方が一般的です。年盤で吉でも月盤で凶の月は避け、このページの「年月とも吉」で確かめてください。考え方は流派によって異なり、占い上の目安です。",
    },
    {
      question: "方位の起点はどこから測りますか？",
      answer:
        "今住んでいる場所（出発地）から見た向きで、真北を基準に測ります。同じ引越し先でも、出発地が違えば方位が変わります。方位磁針の北（磁北）とは数度ずれるのでご注意ください。",
    },
  ];

  /*
    前の年・次の年の同じ本命星。年別ページは houiPublishedYears() の年だけ開けるので、
    その範囲の外（最初の年の前、最後の年の次）には出さない。吉方位は同じ
    getYearDirections から出す。
  */
  const adjacentYears = (
    [
      { year: year - 1, relation: "prev" },
      { year: year + 1, relation: "next" },
    ] as const
  )
    .filter((item) => houiPublishedYears().includes(item.year))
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
        description={yearStarDescription(year, star)}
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
        <PastYearNotice year={year} subPath={`/${star}`} />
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

        {/*
          要点ボックス。冒頭の一文（上）を補う 3 行で、値はすべて下の表と同じ計算。
          要約を先に読みたい人と、AI の回答に引用される答えのために置く。
        */}
        <section
          aria-labelledby="houi-summary-heading"
          data-testid="houi-summary"
          className="mt-5 rounded-2xl border border-theme-border bg-theme-gold-soft p-5"
        >
          <h2
            id="houi-summary-heading"
            className="text-sm font-bold text-theme-gold"
          >
            要点：{year}年 {name}
          </h2>
          <dl className="mt-3 grid gap-2 text-sm leading-relaxed sm:grid-cols-[auto_1fr] sm:gap-x-4">
            <dt className="font-bold text-ink">1年の吉方位</dt>
            <dd className="text-theme-good">
              {good.length ? good.map((v) => v.jp).join("・") : "なし"}
            </dd>
            <dt className="font-bold text-ink">避けたい方位</dt>
            <dd className="text-theme-bad">
              {bad.length
                ? bad.map((v) => `${v.jp}（${v.label}）`).join("、")
                : "なし"}
            </dd>
            <dt className="font-bold text-ink">引越しに向く月</dt>
            <dd className="text-ink">
              {movingMonths.length
                ? `${movingMonthsText}（年盤と月盤の両方で吉）`
                : "この年は年盤と月盤がそろう月がありません"}
            </dd>
          </dl>
          <p className="mt-3 text-xs leading-relaxed text-ink">
            年盤は立春の{risshun}
            （日本時間・計算値）に切り替わります。ほかの本命星は
            <Link
              href={`/houi/${year}`}
              className="underline hover:text-accent"
            >
              {year}年の本命星別一覧
            </Link>
            で確認できます。方位の吉凶は占い上の目安です。
          </p>
        </section>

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
          <p className="mt-2 text-xs leading-relaxed text-ink-muted">
            各月は節入り（毎月5〜8日ごろ）から始まり、暦の1日ではありません。1月の「年月とも吉」は前年（
            {year - 1}年）の年盤で判定しています。
          </p>
        </section>

        <YearBoardChange year={year} star={star} />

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
          {houiPublishedMonthYears().includes(year) && (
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

        <section aria-labelledby="houi-moving-months-heading" className="mt-10">
          <h2
            id="houi-moving-months-heading"
            className="text-xl font-bold font-serif border-b border-theme-border pb-2"
          >
            {name}が{year}年に引越しに向く月と方位
          </h2>
          <p className="mt-4 text-sm leading-relaxed text-ink">
            引越しは、年盤と月盤の両方で吉になる方位と月を選ぶのが一般的な考え方です。
            {movingMonths.length > 0
              ? `${name}の${year}年でこの条件に合うのは、${movingMonthsText}です。`
              : `${name}の${year}年は、年盤と月盤がそろう月がありません。`}
          </p>
          {movingMonthDetails.length > 0 ? (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[480px] text-xs border-collapse">
                <caption className="sr-only">
                  {year}年 {name}の年盤と月盤の両方で吉になる月と方位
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
                      月盤の期間
                    </th>
                    <th
                      scope="col"
                      className="border border-theme-border p-2 text-left font-bold whitespace-nowrap"
                    >
                      年月とも吉の方位
                    </th>
                    <th
                      scope="col"
                      className="border border-theme-border p-2 text-left font-bold"
                    >
                      日取り
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {movingMonthDetails.map((row) => (
                    <tr key={row.month}>
                      <th
                        scope="row"
                        className="border border-theme-border p-2 text-left font-mono font-bold whitespace-nowrap"
                      >
                        {row.month}月
                      </th>
                      <td className="border border-theme-border p-2">
                        {row.period}
                      </td>
                      <td className="border border-theme-border p-2 font-bold text-theme-good whitespace-nowrap">
                        {row.bothText}
                      </td>
                      <td className="border border-theme-border p-2">
                        {row.calendarHref ? (
                          <Link
                            prefetch={false}
                            href={row.calendarHref}
                            className="underline hover:text-accent"
                          >
                            {year}年{row.month}月の引越しに向く日
                          </Link>
                        ) : (
                          "—"
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            adjacentYears.length > 0 && (
              <p className="mt-3 text-sm leading-relaxed text-ink">
                前後の年の同じ本命星は
                {adjacentYears.map((item, i) => (
                  <span key={item.year}>
                    {i > 0 && "・"}
                    <Link
                      prefetch={false}
                      href={`/houi/${item.year}/${star}`}
                      className="underline hover:text-accent"
                    >
                      {item.year}年の{name}
                    </Link>
                  </span>
                ))}
                で確認できます。
              </p>
            )
          )}
          <p className="mt-3 text-xs leading-relaxed text-ink-muted">
            「日取り」の暦の月は1日から月末までで、月盤の期間（節入りから）とは数日ずれます。日取りは
            <Link
              href={`/calendar/${year}`}
              className="underline hover:text-accent"
            >
              {year}年の天赦日・一粒万倍日・土用の年間一覧
            </Link>
            と
            <Link href="/calendar" className="underline hover:text-accent">
              引越しの日取りを選ぶ
            </Link>
            、生年月日で決まる天中殺は
            <Link
              href="/houi/tenchusatsu"
              className="underline hover:text-accent"
            >
              天中殺の早見
            </Link>
            で合わせて確かめてください。
          </p>
        </section>

        {/* 引越し見積もりの PR 枠の受け皿。P0-4 でタグが届くまで何も描かない */}
        <MovingQuotePrSlot />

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

        {/* 独自の強み「吉方位 × その方位の家賃相場・空き家率」への導線 */}
        <section
          aria-labelledby="houi-rent-compare-heading"
          className="mt-10 rounded-2xl border border-theme-border bg-theme-surface p-5"
        >
          <h2
            id="houi-rent-compare-heading"
            className="text-base font-bold font-serif text-ink"
          >
            吉方位の街の家賃相場と空き家率を比べる
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-ink">
            {good.length
              ? `${name}の${year}年の吉方位（${good.map((v) => v.jp).join("・")}）にある市区町村を、`
              : "方位ごとの市区町村を、"}
            家賃相場と空き家率（総務省統計局「住宅・土地統計調査」）で見比べられます。
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link
              href="/houi/area"
              className="px-4 py-2 rounded-full bg-accent hover:brightness-110 text-on-accent font-bold text-xs"
            >
              今の住まいから方位と家賃相場を調べる
            </Link>
            <Link
              href="/houi/pref"
              className="px-4 py-2 rounded-full border border-theme-border bg-theme-surface text-ink font-bold text-xs hover:border-accent"
            >
              都道府県別の家賃相場と空き家率
            </Link>
          </div>
        </section>

        <AreaEntryLinks heading="吉方位に何があるかを見る" />

        <div className="mt-10">
          <AdBanner />
        </div>

        <section className="mt-10">
          <h2 className="text-xl font-bold font-serif border-b border-theme-border pb-2">
            {year}年のほかの本命星
          </h2>
          {/* 9 星を同じ順で並べ、いまの星は印だけ付ける（相互リンク） */}
          <nav
            aria-label={`${year}年の本命星`}
            data-testid="houi-star-siblings"
            className="mt-4 flex flex-wrap gap-2"
          >
            {STARS.map((s) =>
              s === star ? (
                <span
                  key={s}
                  aria-current="page"
                  className="px-3 py-1.5 rounded-full border border-accent bg-theme-accent-soft text-accent text-xs font-bold"
                >
                  {year}年 {STAR_NAMES[s]}
                </span>
              ) : (
                <Link
                  prefetch={false}
                  key={s}
                  href={`/houi/${year}/${s}`}
                  className="px-3 py-1.5 rounded-full border border-theme-border bg-theme-surface text-xs font-semibold hover:border-accent"
                >
                  {year}年 {STAR_NAMES[s]}
                </Link>
              ),
            )}
          </nav>
          <p className="mt-3 text-xs text-ink-muted">
            9つの本命星の吉方位と引越しに向く月を並べた表は
            <Link
              href={`/houi/${year}`}
              className="underline hover:text-accent"
            >
              {year}年の吉方位・凶方位（本命星別一覧）
            </Link>
            にあります。
          </p>

          <h2 className="text-xl font-bold font-serif border-b border-theme-border pb-2 mt-8">
            ほかの年
          </h2>
          <div className="mt-4 flex flex-wrap gap-2">
            {houiPublishedYears()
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

        <HouiCalcRules year={year} modifiedOn={CONTENT_MODIFIED_ON} />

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
