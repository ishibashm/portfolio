import Link from "next/link";
import { ContentDisclaimer } from "@/components/houi/ContentDisclaimer";
import { PastYearNotice } from "@/components/houi/PastYearNotice";
import { DirectionEffects } from "@/components/houi/DirectionEffects";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import {
  HOUI_BREADCRUMB_LABEL,
  MONTHS,
  STAR_NAMES,
  STARS,
  formatDate,
  getMonthDirections,
  houiMonthHref,
  monthContentYears,
} from "@/lib/kigakuContent";
import { AreaEntryLinks } from "@/components/houi/AreaEntryLinks";
import { BreadcrumbJsonLd } from "@/components/JsonLd";
import { pageOpenGraph } from "@/lib/siteUrl";
import { OperatorByline } from "@/components/OperatorByline";
import { isCanonicalHouiSegment } from "@/lib/houiCanonicalPath";

/**
 * 「2026年3月 一白水星 吉方位」のような、月単位の検索に応えるページ。
 *
 * 引越しは月単位で決めるものなので、年盤だけでは足りない。
 * 九星気学の月は暦月ではなく節入りで切り替わるため、
 * 対象期間を実際の切替日で明示する。
 */

/*
  一覧に無い params も、この頁の notFound() で 404 にする。

  以前は `dynamicParams = false` で経路の側に弾かせていた。**返る番号は
  どちらも 404 で同じ**（standalone のサーバーで実測）だが、false の側は
  弾くたびに Next が `NoFallbackError` を severity=ERROR で吐く。本番の
  エラーログは 24 時間で 23 件のうち **20 件がこれ**で、本物の異常が
  埋もれていた（2026-09-08 に閲覧権限を貰って判明）。

  parse() が知らない年・星・月を弾き、その場で notFound() を呼ぶ。DB も暦エンジンも引かないので、
  知らない URL を叩かれたときの仕事は false のときとほぼ変わらない。
  同じ作りの /blog/[slug] は元から true で、この記録が 1 件も無い。
*/
export const dynamicParams = true;

export function generateStaticParams() {
  return monthContentYears().flatMap((year) =>
    STARS.flatMap((star) =>
      MONTHS.map((month) => ({
        year: String(year),
        star: String(star),
        month: String(month),
      })),
    ),
  );
}

function parse(params: { year: string; star: string; month: string }) {
  /*
    parseInt は "01" を 1 と読む。正規の断片以外は 404。
    実在する月頁へは middleware が 301 で送る。
  */
  if (
    !isCanonicalHouiSegment(params.year) ||
    !isCanonicalHouiSegment(params.star) ||
    !isCanonicalHouiSegment(params.month)
  ) {
    return null;
  }
  const year = Number(params.year);
  const star = Number(params.star);
  const month = Number(params.month);
  if (!houiMonthHref(year, star, month)) return null;
  return { year, star, month };
}

function monthPageTitle(year: number, month: number, name: string): string {
  return `${year}年${month}月 ${name}の吉方位・凶方位｜月盤と節入りを確認`;
}

function monthPageDescription(
  year: number,
  month: number,
  name: string,
  start: Date,
  end: Date,
  good: readonly string[],
): string {
  const span = `${year}年${month}月（${formatDate(start)}〜${formatDate(end)}）`;
  const head =
    good.length > 0
      ? `${span}、${name}の吉方位は${good.join("・")}です。`
      : `${span}、${name}の月盤の吉方位はありません。`;
  return `${head}五黄殺・暗剣殺・月破も確認。節入りで切り替わる対象期間と月盤で、引越しの方位を検討できます。`;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ year: string; star: string; month: string }>;
}): Promise<Metadata> {
  const parsed = parse(await params);
  if (!parsed) return {};
  const { year, star, month } = parsed;
  const name = STAR_NAMES[star];
  const { verdicts, start, end } = getMonthDirections(year, month, star);
  const good = verdicts.filter((v) => v.kind === "good").map((v) => v.jp);

  const title = monthPageTitle(year, month, name);
  const description = monthPageDescription(year, month, name, start, end, good);

  return {
    title,
    description,
    alternates: { canonical: `/houi/${year}/${star}/${month}` },
    /*
      索引には載せない（follow は許す）。理由は
      /houi/area/[code] と同じで、2 年 × 9 星 × 12 か月 = 216 URL を
      同じ雛形で展開しており、変わるのは月盤の数値だけ。

      **年別（/houi/[year]/[star]、27 ページ）は索引に残す。**あちらは
      本命星ごとに吉凶の並びがまるごと変わり、利用者の記録も付くので、
      URL ごとに中身が違う。ここで一緒に外さないこと。
    */
    robots: { index: false, follow: true },
    openGraph: pageOpenGraph(
      `/houi/${year}/${star}/${month}`,
      title,
      description,
      { type: "article" },
    ),
  };
}

export default async function Page({
  params,
}: {
  params: Promise<{ year: string; star: string; month: string }>;
}) {
  const parsed = parse(await params);
  if (!parsed) notFound();
  const { year, star, month } = parsed;
  const name = STAR_NAMES[star];
  const { centerStar, start, end, verdicts } = getMonthDirections(
    year,
    month,
    star,
  );

  const good = verdicts.filter((v) => v.kind === "good");
  const bad = verdicts.filter((v) => v.kind === "bad");

  const tone = {
    good: "bg-theme-good-soft border-theme-border text-theme-good",
    neutral: "bg-theme-subtle border-theme-border text-ink",
    bad: "bg-theme-bad-soft border-theme-border text-theme-bad",
  } as const;

  const path = `/houi/${year}/${star}/${month}`;

  return (
    <div className="min-h-screen bg-background text-ink font-sans">
      {/*
        記事の構造化データ（Article）は付けない。この頁は索引に載せない
        （robots: noindex）ので、構造化データを付けても検索側は使わない。
        Google の Article は「ニュース・ブログ・スポーツ記事のページ」向けの
        もので、月盤の数値を並べた早見表は記事ではない。パンくずだけ残す。
      */}
      <BreadcrumbJsonLd
        items={[
          { name: HOUI_BREADCRUMB_LABEL, path: "/houi" },
          { name: `${year}年`, path: `/houi/${year}` },
          { name: `${year}年 ${name}`, path: `/houi/${year}/${star}` },
          { name: `${month}月`, path },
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
          <Link href={`/houi/${year}/${star}`} className="hover:text-accent">
            {year}年 {name}
          </Link>
          <span className="mx-2">/</span>
          <span>{month}月</span>
        </nav>

        <h1 className="text-3xl md:text-4xl font-bold font-serif tracking-tight leading-snug">
          {year}年{month}月 {name}の吉方位
        </h1>
        <PastYearNotice
          year={year}
          subPath={`/${star}/${month}`}
          about={`この月盤の対象は${formatDate(end)}までです。`}
        />
        <OperatorByline className="mt-3 block text-sm text-ink-muted" />

        <p className="mt-4 text-xs font-semibold text-ink-muted">
          対象期間: {formatDate(start)} 〜 {formatDate(end)}
        </p>

        {/* モバイル（表示の 8 割）の 1 画面目に結論だけを置く。詳しい判定は下で開く。 */}
        <dl
          data-testid="month-summary"
          className="mt-4 grid gap-1 rounded-2xl border border-theme-border bg-theme-surface p-4 text-sm"
        >
          <div className="flex gap-2">
            <dt className="shrink-0 font-bold text-theme-good">吉方位</dt>
            <dd>{good.length ? good.map((v) => v.jp).join("・") : "なし"}</dd>
          </div>
          <div className="flex gap-2">
            <dt className="shrink-0 font-bold text-theme-bad">凶方位</dt>
            <dd>{bad.map((v) => `${v.jp}（${v.label}）`).join("、")}</dd>
          </div>
          <div className="flex gap-2">
            <dt className="shrink-0 font-bold text-theme-gold">注意日</dt>
            <dd>
              {formatDate(start)}の節入りより前は前月の盤（{formatDate(end)}
              まで）
            </dd>
          </div>
        </dl>

        <p className="mt-5 text-sm leading-relaxed text-ink">
          この期間の月盤は中宮が{STAR_NAMES[centerStar]}です。
          {name}の方にとっての各方位は次のとおりです。
          {good.length > 0 ? (
            <>
              吉方位は<b>{good.map((v) => v.jp).join("・")}</b>、
            </>
          ) : (
            <>この月は吉方位に当たる方位がありません。</>
          )}
          避けるべき方位は
          <b>{bad.map((v) => `${v.jp}（${v.label}）`).join("、")}</b>です。
        </p>

        <div className="mt-5 rounded-2xl border border-theme-border bg-theme-surface p-4">
          <p className="text-xs text-ink leading-relaxed">
            九星気学の月は暦の1日ではなく<b>節入り</b>で切り替わります。
            {month}月といっても実際には
            <b>
              {formatDate(start)}から{formatDate(end)}まで
            </b>
            が対象です。月の前半に動く場合は前の月の盤になることがあるのでご注意ください。
          </p>
        </div>

        <section className="mt-10">
          <h2 className="text-xl font-bold font-serif border-b border-theme-border pb-2">
            方位ごとの判定
          </h2>
          <details className="mt-5 group">
            <summary className="cursor-pointer min-h-11 py-2 text-sm font-bold text-accent">
              8方位の詳しい判定を開く
            </summary>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {verdicts.map((v) => (
                <div
                  key={v.direction}
                  className={`rounded-2xl border p-4 ${tone[v.kind]}`}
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
          </details>
        </section>

        <DirectionEffects
          verdicts={verdicts}
          periodLabel={`${year}年${month}月`}
          personalStar={star}
        />

        <section className="mt-10 rounded-2xl border border-theme-border bg-theme-gold-soft p-5">
          <h2 className="text-sm font-bold text-theme-gold">
            年盤と合わせて見てください
          </h2>
          <p className="mt-3 text-xs text-theme-gold leading-relaxed">
            引越しの方位は、年盤と月盤の両方が吉であることを条件にする考え方が一般的です。月盤で吉でも年盤で凶なら避ける、という判断になります。また天中殺は生年月日ごとに決まるため、本命星だけでは分かりません。
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link
              href={`/houi/${year}/${star}`}
              className="px-5 py-2.5 rounded-full border border-theme-border bg-theme-surface text-theme-gold font-bold text-xs hover:border-accent"
            >
              {year}年の年盤を見る
            </Link>
            <Link
              href="/relocation/arbitrage"
              className="px-5 py-2.5 rounded-full bg-accent hover:brightness-110 text-on-accent font-bold text-xs"
            >
              出発地と生年月日を入れて物件で確認する
            </Link>
          </div>
        </section>

        <AreaEntryLinks heading={`${month}月の吉方位に何があるかを見る`} />

        {/*
          広告は置かない。索引から外した雛形展開のページに広告を置くのは、
          AdSense の「有用性の低いコンテンツ」の指摘にそのまま当たる。
          広告は記事・手引き・ホーム・索引ページに絞る。
        */}

        <section className="mt-10">
          <h2 className="text-xl font-bold font-serif border-b border-theme-border pb-2">
            {year}年のほかの月
          </h2>
          <div className="mt-4 flex flex-wrap gap-2">
            {MONTHS.filter((m) => m !== month).map((m) => (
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

          <h2 className="text-xl font-bold font-serif border-b border-theme-border pb-2 mt-8">
            ほかの本命星（{year}年{month}月）
          </h2>
          <div className="mt-4 flex flex-wrap gap-2">
            {STARS.filter((s) => s !== star).map((s) => (
              <Link
                prefetch={false}
                key={s}
                href={`/houi/${year}/${s}/${month}`}
                className="px-3 py-1.5 rounded-full border border-theme-border bg-theme-surface text-xs font-semibold hover:border-accent"
              >
                {STAR_NAMES[s]}
              </Link>
            ))}
          </div>
        </section>

        <ContentDisclaimer />
      </article>
    </div>
  );
}
