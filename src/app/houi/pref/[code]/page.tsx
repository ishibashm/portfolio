import Link from "next/link";
import {
  RentOverview,
  RentComparisonTable,
  RentFaq,
} from "@/components/houi/RentOverview";
import { rankRents, rentFaqs } from "@/lib/rentOverview";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { ContentDisclaimer } from "@/components/houi/ContentDisclaimer";
import { PrefDirectionRent } from "@/components/houi/PrefDirectionRent";
import { directionRentSummary } from "@/lib/prefDirectionRent";
import {
  ArticleJsonLd,
  BreadcrumbJsonLd,
  DatasetJsonLd,
} from "@/components/JsonLd";
import { AdBanner } from "@/components/ads/AdBanner";
import { AffiliatePlacement } from "@/components/ads/AffiliateLink";
import { offersForPath } from "@/lib/affiliateOffers";
import {
  getPrefStats,
  prefNameByCode,
  PREF_REGION,
  regionSiblings,
} from "@/lib/prefContent";
import { PREF_EDITORIAL } from "@/lib/prefEditorial";
import { pageOpenGraph } from "@/lib/siteUrl";
import { OperatorByline } from "@/components/OperatorByline";
import housingStats from "@/data/housingStats.json";
import {
  housingFiguresFor,
  type HousingSnapshotData,
} from "@/lib/housingSnapshot";
import estatRent from "@/data/estatRent.json";
import { officialRentsForPref } from "@/lib/officialRentForPlace";
import { OfficialRentNote } from "@/components/houi/OfficialRentNote";
import type { EstatRentSnapshot } from "@/utils/estatRent";
import { HOUI_BREADCRUMB_LABEL, DIRECTION_LABELS } from "@/lib/kigakuContent";
import {
  fitMetaDescription,
  metaDescriptionFromIntro,
} from "@/lib/editorialMeta";
import { editorialFirst } from "@/lib/editorialAreaLinks";
import { AREA_EDITORIAL } from "@/lib/areaEditorial";
import { ESTAT_API_CREDIT } from "@/lib/estatCredit";
import { listingCoverageScope } from "@/lib/listingFreshness";
import { coreRouteLabel } from "@/lib/siteStructure";

/**
 * 市区町村への 1 行。**解説を書いた頁に印を付ける。**
 *
 * この頁からは県内の全市区町村へ同じ札で並べていたが、そのうち
 * 固有の文章を書いて索引に戻したのは一部（src/lib/areaEditorial.ts）で、
 * 残りは雛形のままの noindex。読み手には「方位ごとに何があるか」まで
 * 書いてある頁のほうが役に立つのに、どれがそれか見分けが付かなかった。
 *
 * 一覧ページ（/houi/area）は同じ印を先に付けてある。**同じ意味の印を
 * 2 通りの見た目にしない**ため、丸の大きさと色をそちらに合わせる。
 */
/*
  **素の JSON を型として読むのはここ 1 か所。**市区町村ページ
  （/houi/area/[code]）と同じ扱い。
*/
const HOUSING = housingStats as unknown as HousingSnapshotData;

/** e-Stat の利用規約が求める出典と加工の明記。文言は規約の指定どおり。 */
const ESTAT_SOURCE =
  "「統計でみる市区町村のすがた」（総務省）を加工して作成。出典：政府統計の総合窓口(e-Stat)（https://www.e-stat.go.jp/）";

/** 1 ㎡あたりの家賃（円/月）。公表値が無ければ null。 */
function rentOf(code: string): number | null {
  return housingFiguresFor(HOUSING, code)?.rentPerSqm ?? null;
}

function AreaLink({
  code,
  city,
  rentPerSqm,
}: {
  code: string;
  city: string;
  /** 1 ㎡あたりの家賃（円/月）。公表値が無ければ null。 */
  rentPerSqm: number | null;
}) {
  return (
    <li className="flex justify-between gap-2">
      <Link
        prefetch={false}
        href={`/houi/area/${code}`}
        className="text-ink hover:text-accent hover:underline"
      >
        {code in AREA_EDITORIAL && (
          <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-accent align-middle" />
        )}
        {city}
      </Link>
      {/* **公表値が無い市区町村は「—」。**0 円と書くと家賃 0 に読める。 */}
      <span className="font-mono text-ink-muted">
        {rentPerSqm === null ? "—" : `${rentPerSqm.toLocaleString()}円/㎡`}
      </span>
    </li>
  );
}

/**
 * 都道府県の家賃相場×方位ページ。
 *
 * 市区町村ページ（/houi/area/[code]）は 1,022 頁の同一雛形で索引から
 * 外した（noindex。#379）。こちらはその上位階層で、**固有の文章を書いた
 * 県だけを公開する**（generateStaticParams が prefEditorial の表から
 * 生成する。全県の機械生成はしない）。
 *
 * Search Console の実測（2026-08-27）で、表示の付くクエリのほぼ全部が
 * 「地名 家賃相場」で、クリックが付いた頁の半分が noindex にした
 * 市区町村頁だった。需要の受け皿を 1 ページ 1 記事の品質でこちらに作る。
 *
 * 数値は areaDirections.json（毎晩再生成）からその場で集計する。
 * 文章（prefEditorial）には変わりうる数字を書かない決め事。
 */

export const revalidate = 3600;

export async function generateStaticParams() {
  return Object.keys(PREF_EDITORIAL).map((code) => ({ code }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ code: string }>;
}): Promise<Metadata> {
  const { code } = await params;
  const pref = prefNameByCode(code);
  if (!pref || !PREF_EDITORIAL[code]) return {};
  const title = `${pref}の家賃相場と方位別の市区町村`;
  const description = fitMetaDescription(
    `${pref}の家賃相場（住宅・土地統計調査）。${metaDescriptionFromIntro(
      PREF_EDITORIAL[code]?.intro,
      `${pref}の市区町村ごとの家賃相場（住宅・土地統計調査）と、県の中心から見た八方位ごとの市区町村を一覧にしました。吉方位から引越し先を選ぶときの比較に。`,
    )}`,
  );
  return {
    title,
    description,
    alternates: { canonical: `/houi/pref/${code}` },
    openGraph: pageOpenGraph(`/houi/pref/${code}`, title, description, {
      type: "article",
      omitImages: true,
    }),
  };
}

export default async function Page({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  const pref = prefNameByCode(code);
  const editorial = PREF_EDITORIAL[code];
  if (!pref || !editorial) notFound();
  const stats = getPrefStats(pref);
  if (!stats) notFound();
  /* 同じ地方で、固有文章を書いて公開している県だけ並べる */
  const siblings = regionSiblings(code).filter((s) => PREF_EDITORIAL[s.code]);

  /*
    **家賃は掲載（賃貸の巡回）から公開統計へ移した**（利用者の依頼
    2026-09-19）。市区町村ページ（#1454）と同じ出どころ・同じ読み口。
    掲載から作った中央値は巡回を止めた 2026-09-13 で凍結していた。

    並べ替えも公開統計で行う。**表示だけ差し替えて順序を掲載のまま
    にしない**（安い順のはずが別の基準で並ぶ）。公表値の無い
    市区町村は安い側にも高い側にも入れない。
  */
  const ranked = rankRents(HOUSING, stats.municipalities);
  const expensive = rankRents(HOUSING, stats.municipalities, "desc");
  const faqs = rentFaqs(HOUSING, pref, stats.municipalities);
  const directions = stats.byDirection.map((g) => ({
    ...g,
    areas: editorialFirst(g.areas),
  }));
  /* 方位ごとの家賃の中央値と差。並び替え前の公表値から作る */
  const directionRent = directionRentSummary(HOUSING, stats.byDirection);
  const path = `/houi/pref/${code}`;
  const affiliate = offersForPath(path)[0];

  return (
    <div className="min-h-screen bg-background text-ink font-sans">
      <ArticleJsonLd
        headline={`${pref}の家賃相場と方位別の市区町村`}
        description={`${pref}の市区町村ごとの家賃相場と、県の中心から見た八方位ごとの市区町村の一覧。`}
        path={path}
        keywords={[pref, "家賃相場", "方位", "引越し"]}
      />
      <DatasetJsonLd
        name={`${pref}の市区町村別家賃相場`}
        description={`${pref}の市区町村ごとに、住宅・土地統計調査から作った借家の 1 ㎡あたりの家賃をまとめたデータ。県の面積重心から見た八方位の区分つき。`}
        path={path}
        dateModified={HOUSING.generatedAt}
      />
      {/* 市区町村ページ（/houi/area/[code]）と同じ並びにする。
          方位の早見表 → エリア別 → 県 → 市区町村 で 1 本に繋がる。 */}
      <BreadcrumbJsonLd
        items={[
          { name: HOUI_BREADCRUMB_LABEL, path: "/houi" },
          { name: "エリア別", path: "/houi/area" },
          { name: pref, path },
        ]}
      />
      <article className="max-w-[1700px] mx-auto px-5 py-12">
        <nav className="text-xs text-ink-muted mb-6">
          <Link href="/houi" className="hover:text-accent">
            {HOUI_BREADCRUMB_LABEL}
          </Link>
          <span className="mx-2">/</span>
          <Link href="/houi/area" className="hover:text-accent">
            エリア別
          </Link>
          <span className="mx-2">/</span>
          <span>{pref}</span>
        </nav>

        <h1 className="text-3xl md:text-4xl font-bold font-serif tracking-tight leading-snug">
          {pref}の家賃と方位別の市区町村
        </h1>
        <OperatorByline className="mt-3 block text-sm text-ink-muted" />

        {affiliate ? (
          <AffiliatePlacement
            offer={affiliate}
            variant="compact"
            className="lg:hidden"
          />
        ) : null}

        <div
          className={
            affiliate
              ? "lg:grid lg:grid-cols-[minmax(0,1fr)_300px] lg:items-start lg:gap-10"
              : undefined
          }
        >
          <div>
            <RentOverview
              snapshot={HOUSING}
              name={pref}
              count={ranked.length}
              source={
                <>
                  <p className="mt-3 text-xs leading-relaxed text-ink-muted">
                    {HOUSING.year} 年 住宅・土地統計調査（e-Stat 表 ID{" "}
                    <a
                      href="https://www.e-stat.go.jp/dbview?sid=0000020108"
                      className="underline"
                    >
                      0000020108
                    </a>
                    ）／{ESTAT_SOURCE}
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                    {ESTAT_API_CREDIT}
                  </p>
                </>
              }
            />
            {ranked.length > 0 && (
              <p className="mt-3 text-sm leading-relaxed text-ink">
                {`比較対象の1㎡あたり家賃は、${ranked[0].figures.rentPerSqm.toLocaleString()}円/月から${ranked[ranked.length - 1].figures.rentPerSqm.toLocaleString()}円/月です。安い順と高い順の表から、それぞれの街の広さや近隣の家賃も確認できます。`}
              </p>
            )}

            {editorial.intro.map((p, i) => (
              <p
                key={i}
                className="mt-5 max-w-[70ch] text-sm leading-relaxed text-ink"
              >
                {p}
              </p>
            ))}

            <div>
              {/* 毎月の公的な値。本体（住宅・土地統計調査）は 5 年ごとなので、
              いまの水準と前年からの動きをここで補う */}
              <OfficialRentNote
                heading={`${pref}の市の民営家賃`}
                rents={officialRentsForPref(
                  estatRent as EstatRentSnapshot,
                  code,
                )}
                month={(estatRent as EstatRentSnapshot).retail.latestMonth}
              />
            </div>
            <p className="mt-4 text-xs leading-relaxed text-ink-muted">
              以下は県内で頁があり、家賃の公表値がある市区町村の比較です。1㎡あたりの月額で並べ、同額は同順位としています。政令市は区単位で、県内の全自治体を網羅した順位ではありません。
            </p>
            <div className="grid gap-4 lg:grid-cols-2">
              <RentComparisonTable
                title="家賃が安い順（先頭5件）"
                rows={ranked.slice(0, 5)}
              />
              <RentComparisonTable
                title="家賃が高い順（先頭5件）"
                rows={expensive.slice(0, 5)}
              />
            </div>
            <details className="mt-4">
              <summary className="cursor-pointer text-xs font-bold text-ink-muted">
                比較対象の全{ranked.length}市区町村を安い順で見る
              </summary>
              <RentComparisonTable title="県内の比較対象一覧" rows={ranked} />
            </details>

            <PrefDirectionRent
              pref={pref}
              year={HOUSING.year}
              summary={directionRent}
            />

            <section className="mt-10">
              <h2 className="text-xl font-bold font-serif border-b border-theme-border pb-2">
                八方位ごとの市区町村と家賃
              </h2>
              <p className="mt-3 max-w-[70ch] text-xs leading-relaxed text-ink-muted">
                方位は{pref}の<b>面積重心</b>
                を基準にした真北基準・伝統区分（東西南北 30 度・四隅 60
                度）です。広い県では県内でも方位が変わるため、実際の引越しでは
                <b>いま住んでいる場所</b>
                から見た方位で判定してください（各市区町村のページと「
                {coreRouteLabel("/relocation/arbitrage")}
                」がその計算をします。物件の募集は載せていません）。
              </p>
              {/* 印の意味。印だけ付けて説明が無いと、色の違いが相場の
              高低や吉凶と読まれかねない。/houi/area の説明と同じ文言。 */}
              <p className="mt-2 text-xs text-ink-muted">
                <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-accent align-middle" />
                が付いている市区町村には、方位ごとの街の並びを書いた解説があります。各方位では解説のある街を先に並べています。
              </p>
              {stats.emptyDirections.length > 0 && (
                <p className="mt-4 max-w-[70ch] rounded-2xl border border-theme-border bg-theme-gold-soft px-4 py-3 text-xs leading-relaxed text-theme-gold">
                  <b>
                    方位の一覧に市区町村が入らない方位:{" "}
                    {stats.emptyDirections
                      .map((d) => DIRECTION_LABELS[d])
                      .join("・")}
                  </b>
                  。この一覧は<b>{listingCoverageScope()}</b>
                  を並べており、以降は更新していません。物件の募集は載せていません。県がその方位に伸びていない場合もあれば、当時の集計に入っていなかった市区町村がある場合もあります。
                  <b>「その方位に街が無い」とは限りません。</b>
                  吉方位がこの方位に出た年は、隣の県も含めて探してください。
                </p>
              )}
              <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {directions.map((g) => (
                  <div
                    key={g.dir}
                    className="rounded-2xl border border-theme-border bg-theme-surface p-4"
                  >
                    <h3 className="font-serif text-base font-bold">{g.jp}</h3>
                    <ul className="mt-2 space-y-1 text-xs">
                      {g.areas.slice(0, 8).map((a) => (
                        <AreaLink
                          key={a.code}
                          code={a.code}
                          city={a.city}
                          rentPerSqm={rentOf(a.code)}
                        />
                      ))}
                    </ul>
                    {g.areas.length > 8 && (
                      <details className="mt-2">
                        <summary className="cursor-pointer select-none text-[11px] font-bold text-ink-muted">
                          残り {g.areas.length - 8} 市区町村を開く
                        </summary>
                        <ul className="mt-2 space-y-1 text-xs">
                          {g.areas.slice(8).map((a) => (
                            <AreaLink
                              key={a.code}
                              code={a.code}
                              city={a.city}
                              rentPerSqm={rentOf(a.code)}
                            />
                          ))}
                        </ul>
                      </details>
                    )}
                  </div>
                ))}
              </div>
            </section>

            <div className="mt-10">
              <AdBanner />
            </div>

            <section className="mt-10 rounded-2xl border border-theme-border bg-theme-surface p-5">
              <h2 className="text-base font-bold font-serif">
                自分の吉方位と突き合わせる
              </h2>
              <p className="mt-3 text-xs leading-relaxed text-ink">
                どの方位が吉かは、本命星（生まれ年）とその年の年盤で決まります。上の一覧と突き合わせるには、まず自分の本命星を確かめてください。
              </p>
              <div className="mt-4 flex flex-wrap gap-3">
                <Link
                  href="/houi"
                  className="inline-flex px-5 py-2.5 rounded-full bg-accent hover:brightness-110 text-on-accent font-bold text-xs"
                >
                  本命星と吉方位を調べる
                </Link>
                <Link
                  href="/relocation/arbitrage"
                  className="inline-flex px-5 py-2.5 rounded-full border border-theme-border bg-theme-surface hover:bg-theme-accent-soft text-ink font-bold text-xs"
                >
                  {coreRouteLabel("/relocation/arbitrage")}
                </Link>
              </div>
            </section>

            {/* 県ページ同士の導線。ここが無く、複数県を見比べるには
            一度 /houi へ戻るしかなかった */}
            {siblings.length > 0 && (
              <nav className="mt-10 rounded-2xl border border-theme-border bg-theme-surface p-5">
                <h2 className="text-base font-bold font-serif">
                  {PREF_REGION[code]}のほかの県
                </h2>
                <p className="mt-2 text-xs leading-relaxed text-ink">
                  {
                    "引越し先の候補が複数の県にまたがるときは、同じ見方で並べたこちらも合わせてどうぞ。"
                  }
                </p>
                <ul className="mt-3 flex flex-wrap gap-2">
                  {siblings.map((s) => (
                    <li key={s.code}>
                      <Link
                        href={`/houi/pref/${s.code}`}
                        className="inline-flex rounded-full border border-theme-border bg-theme-surface px-3 py-1.5 text-xs font-bold text-ink hover:bg-theme-accent-soft"
                      >
                        {s.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              </nav>
            )}

            <p className="mt-8 max-w-[70ch] text-xs leading-relaxed text-ink-muted">
              家賃と空き家率は住宅・土地統計調査の公表値を加工した参考値です。調査年・住宅の広さ・対象の違いに注意し、現在の募集条件は個別に確かめてください。
            </p>

            {/* 県内のニュース（他社の RSS の見出し）は 2026-09-21 に外した。
            市区町村ページと同じ理由（規約を確認できていない。backlog 33 節）。 */}

            <RentFaq items={faqs} />
            <ContentDisclaimer />
          </div>
          {affiliate ? (
            <aside className="hidden lg:block lg:sticky lg:top-8">
              <AffiliatePlacement offer={affiliate} variant="sidebar" />
            </aside>
          ) : null}
        </div>
      </article>
    </div>
  );
}
