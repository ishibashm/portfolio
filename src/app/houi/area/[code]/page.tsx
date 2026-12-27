import Link from "next/link";
import {
  RentOverview,
  RentComparisonTable,
  RentFaq,
} from "@/components/houi/RentOverview";
import {
  rankRents,
  rentRows,
  nearbyRentPlaces,
  rentFaqs,
} from "@/lib/rentOverview";
import { MonthlyDirectionsLink } from "@/components/houi/MonthlyDirectionsLink";
import { ContentDisclaimer } from "@/components/houi/ContentDisclaimer";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import {
  AREAS,
  emptyDirections,
  findArea,
  neighboursByDirection,
  siblingAreas,
} from "@/lib/areaContent";
import {
  HOUI_BREADCRUMB_LABEL,
  DIRECTIONS,
  DIRECTION_LABELS,
  STAR_NAMES,
  STARS,
  contentYears,
  getYearDirections,
} from "@/lib/kigakuContent";
import { DatasetJsonLd, BreadcrumbJsonLd } from "@/components/JsonLd";
import { editorialFirst } from "@/lib/editorialAreaLinks";
import { AREA_EDITORIAL } from "@/lib/areaEditorial";
import { ESTAT_API_CREDIT } from "@/lib/estatCredit";
import { prefCodeByName } from "@/lib/prefContent";
import {
  META_DESCRIPTION_MAX,
  fitMetaDescription,
  metaDescriptionFromIntro,
} from "@/lib/editorialMeta";
import { INDEXED_ROBOTS, NOINDEX_ROBOTS } from "@/lib/siteStructure";
import { pageOpenGraph } from "@/lib/siteUrl";
import { CityPortalLinks } from "@/components/portal/CityPortalLinks";
import { AffiliatePlacement } from "@/components/ads/AffiliateLink";
import { areaAffiliateOffer, isIndexedArea } from "@/lib/areaAffiliate";
import housingStats from "@/data/housingStats.json";
import {
  housingFiguresFor,
  rentDiffPct,
  type HousingSnapshotData,
} from "@/lib/housingSnapshot";
import estatRent from "@/data/estatRent.json";
import { officialRentForArea } from "@/lib/officialRentForPlace";
import { OfficialRentNote } from "@/components/houi/OfficialRentNote";
import type { EstatRentSnapshot } from "@/utils/estatRent";

/**
 * 「○○市から見た方位別のエリアと相場」。
 *
 * 方位は出発地からの向きで決まるため、市区町村どうしの位置関係は固定で、
 * 静的ページとして成立する。九星気学の記事は「北東が吉」までしか言えないが、
 * このページは「では北東に何があり、いくらか」まで繋ぐ。
 *
 * 載せているのは自前で集計した相場と方位判定だけで、
 * 物件そのものの情報は載せていない。
 */

/*
  一覧に無い params も、この頁の notFound() で 404 にする。

  以前は `dynamicParams = false` で経路の側に弾かせていた。**返る番号は
  どちらも 404 で同じ**（standalone のサーバーで実測）だが、false の側は
  弾くたびに Next が `NoFallbackError` を severity=ERROR で吐く。本番の
  エラーログは 24 時間で 23 件のうち **20 件がこれ**で、本物の異常が
  埋もれていた（2026-09-08 に閲覧権限を貰って判明）。

  findArea() が知らない code を弾き、その場で notFound() を呼ぶ。DB も暦エンジンも引かないので、
  知らない URL を叩かれたときの仕事は false のときとほぼ変わらない。
  同じ作りの /blog/[slug] は元から true で、この記録が 1 件も無い。
*/
/** e-Stat の利用規約が求める出典と加工の明記。文言は規約の指定どおり。 */
const ESTAT_SOURCE =
  "「統計でみる市区町村のすがた」（総務省）を加工して作成。出典：政府統計の総合窓口(e-Stat)（https://www.e-stat.go.jp/）";

export const dynamicParams = true;

/*
  **素の JSON を型として読むのはここ 1 か所。**`resolveJsonModule` が
  作る型は 1,235 市区町村ぶんのオブジェクトリテラルで、そのまま持ち回ると
  tsc が重くなる。読む側は `HousingSnapshotData` だけを見る（#149 の
  「外部 JSON は読む枝だけ型にして 1 か所に閉じ込める」と同じ扱い）。
*/
const HOUSING = housingStats as unknown as HousingSnapshotData;

/*
  **事前生成するのは、固有の編集文がある頁だけ。**残りは要求が来たときに作る。

  以前は AREAS 全件（実測 1,156 頁）をビルド時に焼いていた。イメージの
  実測 793 MB のうち **554 MB（7 割）がこの事前生成**で、デプロイ 1 回に
  つき圧縮後 111 MB の層が Artifact Registry に積まれる。デプロイは
  日 30〜70 回あるので、1 MB の削減が 1 日 30〜70 MB になる
  （docs/improvement-backlog.md 24 節・24-b 節に実測）。

  **落ちる機能は無い。**#1135 で `dynamicParams = true` にしてあるので、
  ここが返さない code も要求時に作られる（404 にはならない）。索引に
  載せていない頁は robots が noindex なので検索結果からは来ず、
  描画も DB と暦エンジンを引かず areaDirections.json と静的な import
  だけで済む。

  払うのは**その頁の初回アクセスだけ**が遅くなること（インスタンス
  ごとに 1 回）。得るのはイメージと保管料とビルド時間。

  robots と sitemap は編集文と住宅統計の両方がある頁に絞っており、全頁をビルド時に
  焼くと容量削減が失われる。事前生成だけは編集文のある頁に絞り、その他は
  dynamicParams で初回アクセス時に生成する。
*/
export function generateStaticParams() {
  return AREAS.filter((a) => AREA_EDITORIAL[a.code]).map((a) => ({
    code: a.code,
  }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ code: string }>;
}): Promise<Metadata> {
  const area = findArea((await params).code);
  if (!area) return {};
  /*
    検索語に合わせて「家賃相場」を前に出す（2026-10-01）。Search Console の
    3 か月の実測で、この頁に表示が付くのはほぼ「深谷市 家賃相場」「諫早市
    家賃相場」の形（27〜45 位）。以前の「〜から見た方位別のエリアと家賃
    相場」は、地名のすぐ後ろに検索語が来ない。頁はその市区町村の借家の
    家賃（住宅・土地統計調査）を冒頭に出しているので、名乗りと中身は合う
  */
  const title = `${area.full}の家賃相場と、方位別に見た周辺の街`;
  const hasLocalData = isIndexedArea(area.code, HOUSING);
  /* 文章のある頁は、その 1 段落目から作る。既定の 1 文は地名しか
     変わらず、索引に戻した頁どうしで description が同じになる */
  const areaIntro = metaDescriptionFromIntro(
    AREA_EDITORIAL[area.code]?.intro,
    `${area.full}を出発地としたとき、北・北東・東・南東・南・南西・西・北西それぞれにどの市区町村があり、家賃相場がいくらかをまとめています。引越しの方位を決めるときの比較に。`,
  );
  const areaPrefix = `${area.full}の家賃相場（住宅・土地統計調査）。`;
  let description = fitMetaDescription(`${areaPrefix}${areaIntro}`);
  /*
    1 文目だけで 120 字を超える頁（横浜市神奈川区など）は、文の途中で
    切らずに、前置きの「（住宅・土地統計調査）」だけを外して収める。
    それでも入らなければ、切り詰めた前置きだけにはせず元の文を残す。
  */
  if (
    `${areaPrefix}${areaIntro.split("。")[0]}。`.length > META_DESCRIPTION_MAX
  ) {
    const shortPrefix = `${area.full}の家賃相場。`;
    description =
      `${shortPrefix}${areaIntro.split("。")[0]}。`.length <=
      META_DESCRIPTION_MAX
        ? fitMetaDescription(`${shortPrefix}${areaIntro}`)
        : `${areaPrefix}${areaIntro}`;
  }
  return {
    title,
    description,
    alternates: { canonical: `/houi/area/${area.code}` },
    /*
      固有の編集文があり、かつ住宅・土地統計調査の地域別データがある頁だけを index にする。
      統計値のない頁も吉方位から街を探す道具として残すが、固有情報が
      方位と地名だけになるため noindex, follow とする。sitemap も同じ
      データ判定で絞り、検索エンジンへの指示を食い違わせない。
    */
    /*
      **頁側で robots を宣言すると layout.tsx の設定は丸ごと上書きされる。**
      以前ここは `{ index: ..., follow: true }` を直に書いていたため、
      索引に戻した頁が `max-image-preview: large` を落としていた。
      定義は siteStructure に 1 つだけ置いてある。
    */
    robots: hasLocalData ? INDEXED_ROBOTS : NOINDEX_ROBOTS,
    openGraph: pageOpenGraph(`/houi/area/${area.code}`, title, description, {
      type: "article",
    }),
  };
}

export default async function Page({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const area = findArea((await params).code);
  if (!area) notFound();

  const groups = neighboursByDirection(area);
  const year = contentYears()[0];
  /* 固有の文章がある市区町村だけ。無ければ雛形のまま（noindex） */
  const editorial = AREA_EDITORIAL[area.code];

  // その年に各本命星がどの方位を吉とするか。方位別の一覧と突き合わせられるようにする。
  const goodByStar = STARS.map((s) => ({
    star: s,
    dirs: getYearDirections(year, s)
      .verdicts.filter((v) => v.kind === "good")
      .map((v) => v.direction),
  }));

  const populated = DIRECTIONS.filter((d) => groups[d].length > 0);
  /* 候補が無い方位。**これを出さないと「街が無い」のか「頁が出し
     忘れている」のか読む側に分からない**（lib/areaContent の註）。
     行き止まりなのか、遠いだけなのかも分けて出す。 */
  const empty = emptyDirections(area);
  /* 3 通りに分かれる。取り違えると「街が無い」と嘘をつく（#832〜#835）。
     実測では空の 709 方位が 遠いだけ 114 / 掲載漏れ 368 / 行き止まり 227 */
  /* **4 通りある。**2026-09-04 まで 3 通りで分けており、4 つ目
     （近すぎて外れているだけ）を行き止まりに混ぜていた。すぐ隣に街の
     ある 6 方位に「海や山で陸が尽きています」と出していた。 */
  /* 見る順番が要る。**150km 以内に掲載の無い街があるか**を先に見る。
     以前は hasBeyondRange を先に見ていたので、鹿児島市の南西（南九州市
     27km）が「150km 以内に候補が入らない」に入り、逆に釧路市の南
     （いちばん近い街が小笠原村 1,958km）が「街はあるが掲載が無い」に
     入って名前が 1 つも出なかった（2026-09-06 に 73 + 88 方位）。 */
  const notListed = empty.filter((e) => e.hasWithinRangeMunicipality);

  /*
    **相場は掲載（賃貸の巡回）から公開統計へ移した**（利用者の依頼
    2026-09-19）。巡回は規約に従って止めてあり、掲載から作った中央値と
    ㎡単価は 2026-09-13 で凍結していた。凍結した数字を出し続けるより、
    毎年更新される公開統計を出すほうが正しい。

    出どころは e-Stat「統計でみる市区町村のすがた」Ｈ 居住（表
    0000020108）。方位別の読み口（/api/housing-stats/by-direction）と
    同じもので、割り算は `lib/housingSnapshot` に 1 つだけ置いてある。

    **公表値が無い市区町村がある。**1,161 頁のうち行があるのは 1,062、
    家賃まであるのは 878（2026-09-19 実測）。無い頁は数字を作らず、
    無いと書く。町村と、2024 年に再編された浜松市の区が欠ける。
  */
  const figures = housingFiguresFor(HOUSING, area.code);
  /* 150km 以内には無く、どこかにはある＝先にしか無い。掲載の有無を
     問わない母集団（hasAnyMunicipality）で見る */
  const farOnly = empty.filter(
    (e) => !e.hasWithinRangeMunicipality && e.hasAnyMunicipality,
  );
  const tooClose = empty.filter(
    (e) => !e.hasAnyMunicipality && e.hasNearMunicipality,
  );
  const deadEnd = empty.filter(
    (e) => !e.hasAnyMunicipality && !e.hasNearMunicipality,
  );
  const siblings = editorialFirst(siblingAreas(area, AREAS.length)).slice(
    0,
    24,
  );
  /* 県ページは 47 県ぶん全部ある（prefEditorial に 47 県そろっている）。
     市区町村ページからは今まで上へ辿れず、県 → 市区町村の片道だった。 */
  const prefCode = prefCodeByName(area.pref);
  /* 解説のある頁を先にして 24 件で切る。県によっては 60 件以上
     あるので、切っていることを黙っていると「これで全部」に見える。 */
  const prefAreaCount = AREAS.filter((a) => a.pref === area.pref).length - 1;

  const prefPlaces = AREAS.filter((a) => a.pref === area.pref);
  const ranking = rankRents(HOUSING, prefPlaces);
  const rank = ranking.find((r) => r.code === area.code)?.rank;
  const nearby = nearbyRentPlaces(
    Object.values(groups).flat(),
    area.code.slice(0, 2),
  );
  const faqs = rentFaqs(HOUSING, area.full, prefPlaces, area.code);
  const path = `/houi/area/${area.code}`;
  /* 1都3県かつ索引対象（編集文と住宅統計あり）の頁だけにハコブを出す */
  const affiliate = areaAffiliateOffer(area.code, HOUSING);

  return (
    <div className="min-h-screen wg-page text-ink font-sans">
      {/*
        description は 50 文字以上にする。Google の Dataset は 50〜5000 字を
        求め、以前の文（45 字）は Search Console で「文字列長が無効」の
        重大な問題として弾かれていた。地名は短いものだと 4 文字なので、
        地名を除いた地の文だけで 50 字を超える長さにしてある。
      */}
      <DatasetJsonLd
        name={`${area.full}の家賃相場と、方位別に見た周辺の街`}
        description={`${area.full}を出発地として、北・北東・東・南東・南・南西・西・北西の八方位ごとに、その方角に位置する市区町村の一覧と、住宅・土地統計調査から作った借家の家賃と空き家率をまとめたデータ。九星気学の吉方位から引越し先を探すときの判断材料に使う。`}
        path={path}
        dateModified={HOUSING.generatedAt}
      />
      <BreadcrumbJsonLd
        items={[
          { name: HOUI_BREADCRUMB_LABEL, path: "/houi" },
          { name: "エリア別", path: "/houi/area" },
          ...(prefCode
            ? [{ name: area.pref, path: `/houi/pref/${prefCode}` }]
            : []),
          { name: area.full, path },
        ]}
      />
      {/* 幅は全画面で 1700px に揃える（1/3 と同じ理由）。 */}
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
          {prefCode && (
            <>
              <Link
                href={`/houi/pref/${prefCode}`}
                className="hover:text-accent"
              >
                {area.pref}
              </Link>
              <span className="mx-2">/</span>
            </>
          )}
          <span>{area.full}</span>
        </nav>

        <h1 className="text-3xl md:text-4xl font-bold font-serif tracking-tight leading-snug">
          {area.full}の家賃相場と、方位別に見た周辺の街
        </h1>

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
            <p className="mt-5 text-sm leading-relaxed text-ink-muted">
              吉方位が分かっても、その方位に実際どんな街があっていくらなのかが分からないと引越し先は決められません。
              {area.full}
              を出発地として、八方位それぞれにある市区町村と、住宅・土地統計調査から作った借家の家賃をまとめました。
            </p>

            <RentOverview
              snapshot={HOUSING}
              code={area.code}
              name={area.full}
              rank={rank}
              count={ranking.length}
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

            {/* 固有の文章。書いた市区町村だけが索引に載る（AREA_EDITORIAL）。
            数字は下の札とデータ側が持ち、ここは地理の構造だけを書く */}
            {editorial && (
              <div className="mt-5 space-y-3">
                {editorial.intro.map((paragraph, i) => (
                  <p
                    key={i}
                    className="max-w-[70ch] text-sm leading-relaxed text-ink-muted"
                  >
                    {paragraph}
                  </p>
                ))}
              </div>
            )}

            {prefCode && (
              <p className="mt-3 text-xs text-ink-muted">
                <Link
                  href={`/houi/pref/${prefCode}`}
                  className="underline hover:text-accent"
                >
                  {area.pref}の家賃を安い順・高い順で比べる
                </Link>
              </p>
            )}
            <div>
              {/* 毎月の公的な値（県庁所在市と人口 15 万以上の市だけ）。政令市の
              区には市の値を出す。当たる市が無ければ札ごと出さない */}
              {(() => {
                const snap = estatRent as EstatRentSnapshot;
                const r = officialRentForArea(snap, area.code, area.city);
                return r ? (
                  <OfficialRentNote
                    heading={
                      r.name === area.city
                        ? `${r.name}の民営家賃`
                        : `${r.name}（${area.city}を含む）の民営家賃`
                    }
                    rents={[r]}
                    month={snap.retail.latestMonth}
                  />
                ) : null;
              })()}
            </div>

            {/* 相場の札のすぐ下。**この頁は「いくらか」までしか答えない。**
            賃貸の巡回は規約に従って止めたので（backlog 29 節）、募集中の
            部屋は持っていない。次に読む人がやりたいのは「その街の部屋を
            見る」ことなので、そこで渡す。1 頁 1 か所だけに置く（方位ごと
            の表の各行に貼ると 1 頁 96 本の外部リンクになる）。 */}
            <CityPortalLinks
              code={area.code}
              cityName={area.full}
              className="mt-3"
            />

            <RentComparisonTable
              title="近隣の市区町村と家賃・空き家率を比べる"
              rows={rentRows(HOUSING, nearby)}
              origin={figures}
            />
            <p className="mt-3 text-xs leading-relaxed text-ink-muted">
              下の方位一覧にある同県の市区町村から、距離が近い順に最大8件を選びました。境界が接している自治体の一覧ではありません。
              {`家賃差＝（比較先の1㎡あたり家賃−${area.city}の1㎡あたり家賃）÷${area.city}の1㎡あたり家賃×100（整数に丸め）。公表値がない場合は比較しません。`}
            </p>

            <section className="mt-10">
              <h2 className="text-xl font-bold font-serif border-b border-theme-border pb-2">
                方位ごとのエリア
              </h2>
              <p className="text-xs text-ink-muted mt-3">
                {area.full}の中心から 5〜150km
                の範囲。距離が近い順に並べています。
              </p>

              {/* 候補の入らない方位。吉方位が出ても引越し先が無いので、
              候補の一覧より先に置く。**3 通りある。**

              1. 行き止まり … 海や山で陸が尽きている（227 方位）
              2. 掲載漏れ … 街はあるが掲載を集計できていない（368）
              3. 遠いだけ … 150km より先には掲載がある（114）

              **1 と 2 を混ぜない。**混ざっていたのが #832〜#834 の
              不具合で、「行き止まり」と断定していた 595 のうち正しかった
              のは 227 だけだった（長崎市の西に五島市、釧路町の東に
              厚岸町）。掲載側の母集団（areaDirections、1,119 件）だけを
              見ていたのが原因で、#835 で全国 1,894 市区町村の代表点を
              入れて分けられるようになった。

              2 は**名前まで出す**（#841）。「街はあるが掲載が無い」で
              終えると読む側が次に進めない。 */}
              {deadEnd.length > 0 && (
                <p className="mt-3 rounded-xl border border-amber-200 dark:border-theme-border bg-amber-50/80 dark:bg-theme-gold-soft px-3 py-2 text-xs leading-relaxed text-amber-900 dark:text-theme-gold">
                  <b>
                    市区町村が 1 つも無い方位:{" "}
                    {deadEnd
                      .map((e) => DIRECTION_LABELS[e.direction])
                      .join("・")}
                  </b>
                  。海や山で陸が尽きています。掲載の有無ではなく
                  <b>全国 1,894 市区町村の位置で確かめた</b>
                  結果なので、暦の上でこの方位が吉に出ても引越し先はありません。別の方位で探すことになります。
                </p>
              )}
              {tooClose.length > 0 && (
                <p className="mt-2 rounded-xl border border-violet-200 bg-violet-50/80 dark:bg-violet-950/40 px-3 py-2 text-xs leading-relaxed text-violet-900 dark:text-violet-300">
                  <b>
                    近すぎて一覧から外れている方位:{" "}
                    {tooClose
                      .map((e) => DIRECTION_LABELS[e.direction])
                      .join("・")}
                  </b>
                  。
                  {tooClose
                    .map(
                      (e) =>
                        `${DIRECTION_LABELS[e.direction]}は${e.nearestTooClose
                          .map((n) => `${n.city}（${n.distanceKm}km）`)
                          .join("、")}`,
                    )
                    .join("、")}
                  があります。
                  <b>行き止まりではありません。</b>
                  {
                    "この一覧は 5km 未満を外しています。距離が近いほど八方位のどこに当たるかが代表点のわずかな差で変わるためで、街が無いという意味ではありません。"
                  }
                </p>
              )}
              {notListed.length > 0 && (
                <div className="mt-2 rounded-xl border border-sky-200 bg-sky-50/80 dark:bg-theme-accent-soft px-3 py-2 text-xs leading-relaxed text-sky-900 dark:text-theme-link">
                  <p>
                    <b>
                      街はあるが、この一覧に候補が入らない方位:{" "}
                      {notListed
                        .map((e) => DIRECTION_LABELS[e.direction])
                        .join("・")}
                    </b>
                    。市区町村は実在しますが、その賃貸の掲載をまだ集計できていません。
                    <b>行き止まりではありません。</b>
                    吉方位がこの方位に出た年は、この一覧の外も含めて探してください。
                  </p>
                  {/* 実在する街の名前まで出す。「街はある」で終えると読む側は
                  次に何もできない。名前と距離があれば掲載の外を自分で
                  当たれる。150km より遠い相手は挙げない（areaContent の
                  註。切った結果ここが空になる方位もあるが、上の文だけで
                  意味は通る） */}
                  {notListed.some((e) => e.nearestUnlisted.length > 0) && (
                    <ul className="mt-1.5 space-y-0.5">
                      {notListed
                        .filter((e) => e.nearestUnlisted.length > 0)
                        .map((e) => (
                          <li key={e.direction}>
                            <b>{DIRECTION_LABELS[e.direction]}</b>：
                            {e.nearestUnlisted
                              .map((u) => `${u.city}（${u.distanceKm}km）`)
                              .join("、")}
                          </li>
                        ))}
                    </ul>
                  )}
                </div>
              )}
              {farOnly.length > 0 && (
                <p className="mt-2 rounded-xl border border-theme-border bg-theme-subtle px-3 py-2 text-xs leading-relaxed text-ink-muted">
                  <b>
                    150km 以内に市区町村が無い方位:{" "}
                    {farOnly
                      .map((e) => DIRECTION_LABELS[e.direction])
                      .join("・")}
                  </b>
                  。いちばん近い街でも、この一覧の範囲より遠いという意味です。行き止まりではありません。
                </p>
              )}

              <div className="mt-6 space-y-6">
                {populated.map((d) => (
                  <div key={d}>
                    <h3 className="text-base font-bold font-serif flex items-baseline gap-2">
                      <span>{DIRECTION_LABELS[d]}</span>
                      <span className="text-xs font-normal text-ink-muted">
                        {groups[d].length}エリア
                      </span>
                    </h3>
                    <div className="mt-3 overflow-x-auto">
                      <table className="w-full text-xs border-collapse">
                        <thead>
                          <tr className="bg-theme-subtle">
                            <th className="border border-theme-border p-2 text-left font-bold">
                              市区町村
                            </th>
                            <th className="border border-theme-border p-2 text-right font-bold">
                              距離
                            </th>
                            <th className="border border-theme-border p-2 text-right font-bold">
                              家賃（円/㎡）
                            </th>
                            <th className="border border-theme-border p-2 text-right font-bold">
                              1戸の目安
                            </th>
                            <th className="border border-theme-border p-2 text-right font-bold">
                              {area.city}比
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {groups[d].slice(0, 12).map((n) => {
                            /* 方位ごとの一覧も同じ公開統計から引く。**頁の札と
                           別の出どころにしない。**公表値の無い市区町村は
                           「—」。0 と書くと家賃が 0 円に読める。 */
                            const f = housingFiguresFor(HOUSING, n.code);
                            const diff = rentDiffPct(figures, f);
                            return (
                              <tr key={n.code}>
                                <td className="border border-theme-border p-2">
                                  <Link
                                    prefetch={false}
                                    href={`/houi/area/${n.code}`}
                                    className="hover:text-accent font-semibold"
                                  >
                                    {n.full}
                                  </Link>
                                </td>
                                <td className="border border-theme-border p-2 text-right font-mono">
                                  {n.distanceKm}km
                                </td>
                                <td className="border border-theme-border p-2 text-right font-mono">
                                  {f?.rentPerSqm?.toLocaleString() ?? "—"}
                                </td>
                                <td className="border border-theme-border p-2 text-right font-mono">
                                  {f?.monthlyRentEstimate?.toLocaleString() ??
                                    "—"}
                                </td>
                                <td
                                  className={`border border-theme-border p-2 text-right font-mono font-bold ${
                                    diff === null
                                      ? "text-ink-muted"
                                      : diff < 0
                                        ? "text-emerald-700 dark:text-theme-good"
                                        : diff > 0
                                          ? "text-rose-700 dark:text-theme-bad"
                                          : "text-ink-muted"
                                  }`}
                                >
                                  {diff === null
                                    ? "—"
                                    : `${diff > 0 ? "+" : ""}${diff}%`}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/*
          広告は置かない。索引から外した雛形展開のページに広告を置くのは、
          AdSense の「有用性の低いコンテンツ」の指摘にそのまま当たる。
          広告は記事・手引き・ホーム・索引ページに絞る。
        */}

            <section className="mt-10">
              <h2 className="text-xl font-bold font-serif border-b border-theme-border pb-2">
                {year}年、自分にとっての吉方位はどれか
              </h2>
              <p className="mt-4 text-sm leading-relaxed text-ink-muted">
                方位の吉凶は本命星ごとに違います。{year}
                年の年盤では次のとおりです。上の表と突き合わせてください。
              </p>
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-theme-subtle">
                      <th className="border border-theme-border p-2 text-left font-bold">
                        本命星
                      </th>
                      <th className="border border-theme-border p-2 text-left font-bold">
                        {year}年の吉方位
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {goodByStar.map((g) => (
                      <tr key={g.star}>
                        <td className="border border-theme-border p-2">
                          <Link
                            prefetch={false}
                            href={`/houi/${year}/${g.star}`}
                            className="font-semibold hover:text-accent"
                          >
                            {STAR_NAMES[g.star]}
                          </Link>
                        </td>
                        <td className="border border-theme-border p-2">
                          {g.dirs.length
                            ? g.dirs.map((d) => DIRECTION_LABELS[d]).join("・")
                            : "この年は吉方位なし"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-3 text-xs text-ink-muted leading-relaxed">
                自分の本命星が分からない場合は
                <Link href="/houi" className="underline hover:text-accent">
                  生まれ年から引ける早見表
                </Link>
                をご覧ください。年盤で吉でも月によって変わるため、実際に動く月の月盤も確認してください。いまの月盤は
                <MonthlyDirectionsLink className="underline hover:text-accent" />
                にあります。
              </p>
            </section>

            <section className="mt-10 rounded-2xl border border-amber-200 dark:border-theme-border bg-amber-50 dark:bg-theme-gold-soft p-5">
              <h2 className="text-sm font-bold text-amber-900 dark:text-theme-gold">
                この表の読み方と限界
              </h2>
              <ul className="mt-3 text-xs text-amber-900 dark:text-theme-gold leading-relaxed list-disc pl-5 space-y-1.5">
                <li>
                  方位は市区町村の<b>中心どうし</b>
                  で計算しています。同じ市の中でも端のほうは方位が変わることがあります。実際の物件で確認してください。
                </li>
                <li>
                  家賃は住宅・土地統計調査の 1 畳当たり家賃を 1
                  ㎡あたりに直したものです。間取りや築年数の構成がエリアごとに違うため、単純比較には限界があります。公表値の無い市区町村は「—」で出しています。
                </li>
                <li>
                  九星気学は伝統的な考え方であり、科学的に効果が確認されたものではありません。
                </li>
              </ul>
              <div className="mt-4 flex flex-wrap gap-2">
                <Link
                  href={`/houi/planner?from=${area.code}`}
                  rel="nofollow"
                  prefetch={false}
                  className="inline-flex px-5 py-2.5 rounded-full bg-accent text-on-accent hover:brightness-110 font-bold text-xs transition-colors"
                >
                  {area.full}から吉方位取りを計画する
                </Link>
                <Link
                  href={`/relocation/arbitrage?baseLat=${area.lat}&baseLon=${area.lon}&radiusKm=all&prefecture=${encodeURIComponent(area.pref)}`}
                  className="inline-flex px-5 py-2.5 rounded-full border border-theme-border bg-theme-surface text-ink hover:bg-theme-subtle font-bold text-xs transition-colors"
                >
                  {area.full}を出発地にして物件を探す
                </Link>
              </div>
            </section>

            {/* 方位別の一覧は 5〜150km で切ってあるので、同一市内の区や県内の遠い市は
            そこに出てこない。出発地を選び直したい人のために県で辿れるようにする。 */}
            {siblings.length > 0 && (
              <section className="mt-10">
                <h2 className="text-xl font-bold font-serif border-b border-theme-border pb-2">
                  {area.pref}のほかのエリアを出発地にする
                </h2>
                <p className="mt-3 text-xs text-ink-muted">
                  出発地が変われば方位も変わります。近くにお住まいの場合はこちらから。
                  {siblings.length < prefAreaCount && (
                    <>
                      解説のある街を先に{siblings.length}件（{area.pref}の
                      {prefAreaCount}件中）を出しています。
                    </>
                  )}
                </p>
                {/* 解説を書いた頁には印を付ける。一覧（/houi/area）と同じ規約。
                雛形のままの頁と、方位ごとの街の並びまで書いた頁は中身が違う */}
                <p className="mt-1 text-xs text-ink-muted">
                  <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-accent align-middle" />
                  が付いているエリアには解説があります。
                </p>
                <div className="mt-4 flex flex-wrap gap-2">
                  {siblings.map((s) => (
                    <Link
                      prefetch={false}
                      key={s.code}
                      href={`/houi/area/${s.code}`}
                      className="px-3 py-1.5 rounded-full border border-theme-border bg-theme-surface text-xs font-semibold hover:border-accent transition-colors"
                    >
                      {s.code in AREA_EDITORIAL && (
                        <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-accent align-middle" />
                      )}
                      {s.city}
                    </Link>
                  ))}
                </div>
                <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2">
                  {prefCode && (
                    <Link
                      href={`/houi/pref/${prefCode}`}
                      className="inline-flex text-xs font-semibold text-accent underline hover:text-accent"
                    >
                      {area.pref}全体の相場と方位を見る
                    </Link>
                  )}
                  <Link
                    href="/houi/area"
                    className="inline-flex text-xs font-semibold text-accent underline hover:text-accent"
                  >
                    すべての市区町村から選ぶ（{AREAS.length}エリア）
                  </Link>
                </div>
              </section>
            )}

            {/* その地域のニュース（他社の RSS の見出し）は 2026-09-21 に外した。
            各社の RSS 利用規約をこちらで確認できていないため（backlog 33 節）。
            台帳（data/newsSources）は残してあるので、規約を確かめたら戻せる。 */}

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
