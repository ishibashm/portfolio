import { RelocationStepNavigator } from "@/components/houi/RelocationStepNavigator";
import { currentYearInJapan, HOUI_BREADCRUMB_LABEL } from "@/lib/kigakuContent";
import Link from "next/link";
import type { Metadata } from "next";
import { ContentDisclaimer } from "@/components/houi/ContentDisclaimer";
import { FengShuiLookup } from "@/components/houi/FengShuiLookup";
import { AdBanner } from "@/components/ads/AdBanner";
import { BreadcrumbJsonLd, FaqJsonLd } from "@/components/JsonLd";
import { coreRouteLabel } from "@/lib/siteStructure";
import { pageOpenGraph } from "@/lib/siteUrl";
import { ActiveProfileBadge } from "@/components/profile/ActiveProfileBadge";
import {
  AUSPICIOUS_YOUXING,
  EAST_GROUP,
  GUA_NAME,
  WEST_GROUP,
  buildHonmeiGuaYearRows,
  honmeiGuaSteps,
  readFengShuiByGua,
  type Gua,
  type Sex,
  type YouXing,
} from "@/utils/fengShuiEngine";
import { DIRECTION_LABELS } from "@/utils/directionGeo";

/**
 * 風水（八宅）の頁。
 *
 * ## なぜ独立させたか（利用者の指摘、2026-09-04）
 *
 * 「風水の要素が見れるものがまだサイトに見つからない」。実装は前から
 * あったが、**置き場所が `/houi` の 4 番目の節だけ**だった。専用の URL
 * が無く、ナビの見出しは「本命星と吉方位を調べる」で、サイトのどこにも
 * 「風水」という語が出ない。**中にあると分からないものは、無いのと同じ。**
 *
 * 同じことが `/houi/area` でも起きていて、そのときも「入口が /houi の
 * 中ほどのボタン 1 つしか無かった」と書いてある（siteStructure）。
 * 作った機能に URL とナビの行を与えないと、検索から来た人にしか届かない。
 *
 * ## 九星気学と混ぜない
 *
 * 八宅は**別の流派**で、既定では判定に使っていない。頁を分けたことで
 * その線がはっきりする。**点にして足さない**という決め事は変えていない。
 * 合計すると、どちらの流派の答えでもない数字ができる。
 *
 * 引き方だけはそろえてある（自分が何かを引いて、その人にとっての
 * 8 方位を読む）ので、`/houi` と行き来できるようにしておく。
 */

/*
  「八宅風水」を続けて書く（2026-10-01）。Search Console の実測で、この頁に
  表示が付く語は「八宅風水」「八宅風水 生年月日」で、以前の「風水（八宅）」
  の書き方では検索語がそのまま title に出ない
*/
const TITLE = "八宅風水 自動計算・生年月日から本命卦と吉方位を調べる";
const DESCRIPTION =
  "登録不要。八宅風水の本命卦を、生年月日のうち立春基準の生まれ年と性別から自動計算。1900〜2050年の男女別早見表と、四吉方・四凶方を確認できます。九星気学とは別の考え方として掲載しています。";

const FAQ = [
  {
    question: "八宅風水とは何ですか？",
    answer:
      "住まいの向きと、その人の本命卦の組み合わせから方位を読む風水の流派です。このページでは生まれ年と性別から本命卦を引き、その人にとっての四吉方と四凶方を一覧にします。住まいの向きを含む鑑定とは範囲が違います。",
  },
  {
    question: "八宅風水と九星気学は何が違いますか？",
    answer:
      "八宅風水は住まいの向きと本命卦を見る考え方で、引越しの方位や時期を見る九星気学とは別の流派です。結果が食い違っても点数を足して合計せず、それぞれの体系の答えとして読みます。効果が科学的に確認されたものではありません。",
  },
];

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/houi/fengshui" },
  openGraph: pageOpenGraph("/houi/fengshui", TITLE, DESCRIPTION),
};

/*
  冒頭の「計算式と例」「吉方位の表」は、判定と同じ utils/fengShuiEngine から
  引く（表を手で書かない）。ここの数字が判定と食い違えば、__tests__ が落ちる。
*/
const GUAS: readonly Gua[] = [...EAST_GROUP, ...WEST_GROUP];
const AUSPICIOUS: readonly YouXing[] = AUSPICIOUS_YOUXING;
const INAUSPICIOUS: readonly YouXing[] = ["絶命", "五鬼", "六殺", "禍害"];
const SEX_LABEL: Record<Sex, string> = { male: "男性", female: "女性" };

/** 卦の方位を「遊星 → 方位名」で引く。 */
function directionOf(gua: Gua, youxing: YouXing): string {
  const found = readFengShuiByGua(gua).directions.find(
    (d) => d.youxing === youxing,
  );
  return found ? DIRECTION_LABELS[found.direction] : "";
}

/** 東四命・西四命の吉方位（4 卦で同じ 4 方位になる）。 */
function groupAuspicious(group: readonly Gua[]): string[] {
  return readFengShuiByGua(group[0])
    .directions.filter((d) => d.auspicious)
    .map((d) => DIRECTION_LABELS[d.direction]);
}

const FORMULA_ROWS: { label: string; formula: string }[] = [
  { label: "男性・1900年代生まれ", formula: "（100 − 下2桁）÷ 9 の余り" },
  { label: "男性・2000年代生まれ", formula: "（99 − 下2桁）÷ 9 の余り" },
  { label: "女性・1900年代生まれ", formula: "（下2桁 − 4）÷ 9 の余り" },
  { label: "女性・2000年代生まれ", formula: "（下2桁 + 6）÷ 9 の余り" },
];

const EXAMPLES: { year: number; sex: Sex }[] = [
  { year: 1990, sex: "male" },
  { year: 1990, sex: "female" },
  { year: 2005, sex: "male" },
];

const HONMEI_GUA_YEAR_ROWS = buildHonmeiGuaYearRows(1900, 2050);

/** 式の途中を日本語 1 行にする（数字は honmeiGuaSteps の結果）。 */
function exampleLine(year: number, sex: Sex): string {
  const { base, remainder, replaced, gua } = honmeiGuaSteps(year, sex);
  const yy = year % 100;
  const expr =
    sex === "male"
      ? `${year >= 2000 ? 99 : 100} − ${yy} = ${base}`
      : `${yy} ${year >= 2000 ? "+ 6" : "− 4"} = ${base}`;
  const tail = replaced
    ? `余りは5。5は本命卦にならないので、${sex === "male" ? "男性は2（坤）" : "女性は8（艮）"}に振り替えて`
    : `${base}を9で割った余りは${remainder}で`;
  return `${year}年生まれの${SEX_LABEL[sex]}：${expr}。${tail}、本命卦は${GUA_NAME[gua]}（${groupOf(gua)}）です。`;
}

function groupOf(gua: Gua): string {
  return EAST_GROUP.includes(gua) ? "東四命" : "西四命";
}

export const revalidate = 60;

export default function Page() {
  return (
    <div className="wg-page min-h-screen p-4 font-sans md:p-8">
      <div className="mx-auto max-w-[1700px]">
        <BreadcrumbJsonLd
          items={[
            { name: HOUI_BREADCRUMB_LABEL, path: "/houi" },
            { name: "風水（八宅）", path: "/houi/fengshui" },
          ]}
        />
        <FaqJsonLd items={FAQ} />
        {/* 県ページに無くて指摘された（#802）ので、ここには最初から
            付けておく。検索結果に階層が出る。見た目の名も JSON-LD と揃える。 */}
        <nav
          aria-label="パンくず"
          className="text-[11px] text-slate-500 dark:text-ink-muted"
        >
          <Link href="/houi" className="underline hover:text-theme-link">
            {HOUI_BREADCRUMB_LABEL}
          </Link>
          <span className="mx-1">/</span>
          <span>風水（八宅）</span>
        </nav>

        <h1 className="mt-2 font-serif text-2xl font-bold">{TITLE}</h1>
        <p
          data-testid="fengshui-answer"
          className="mt-3 max-w-[70ch] text-sm font-bold leading-relaxed text-ink"
        >
          八宅風水の吉方位は、生まれ年と性別から出す本命卦で決まります。東四命（
          {EAST_GROUP.map((g) => GUA_NAME[g]).join("・")}）の吉方位は
          {groupAuspicious(EAST_GROUP).join("・")}、西四命（
          {WEST_GROUP.map((g) => GUA_NAME[g]).join("・")}）の吉方位は
          {groupAuspicious(WEST_GROUP).join("・")}です。
        </p>
        <p className="mt-2 text-xs">
          <a href="#fengshui-lookup" className="text-theme-link underline">
            生まれ年と性別を入れて自動計算する
          </a>
        </p>

        <section
          aria-labelledby="fengshui-formula-heading"
          className="mt-6 wg-card p-5"
        >
          <h2 id="fengshui-formula-heading" className="text-sm font-bold">
            本命卦を調べる3つの手順
          </h2>
          <ol className="mt-3 grid gap-2 text-xs leading-relaxed text-ink sm:grid-cols-3">
            <li className="rounded-xl bg-theme-subtle p-3">
              <b className="block text-accent">1. 生まれ年を確認</b>
              立春より前の生まれは、前年を使います。
            </li>
            <li className="rounded-xl bg-theme-subtle p-3">
              <b className="block text-accent">2. 男女別の式で計算</b>
              生まれ年の下2桁を使い、9で割った余りを出します。
            </li>
            <li className="rounded-xl bg-theme-subtle p-3">
              <b className="block text-accent">3. 数字を卦に置き換え</b>
              余りが5のときだけ、男性は坤、女性は艮として扱います。
            </li>
          </ol>
          <p className="mt-2 max-w-[70ch] text-xs leading-relaxed text-ink">
            このページでは、生まれ年を立春（2月3〜4日ごろ）で切って計算します。余りが0のときは9とみなします。
          </p>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <caption className="sr-only">本命卦の計算式</caption>
              <thead>
                <tr className="border-b">
                  <th scope="col" className="p-2">
                    生まれ
                  </th>
                  <th scope="col" className="p-2">
                    式（余りが本命卦の数字）
                  </th>
                </tr>
              </thead>
              <tbody>
                {FORMULA_ROWS.map((row) => (
                  <tr
                    key={row.label}
                    className="border-b border-theme-border align-top"
                  >
                    <th scope="row" className="p-2 whitespace-nowrap">
                      {row.label}
                    </th>
                    <td className="p-2">{row.formula}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 max-w-[70ch] text-xs leading-relaxed text-ink">
            余りが5になったときは、5が本命卦にならないため、男性は2（坤）、女性は8（艮）に振り替えます。数字と卦の対応は
            {GUAS.map((g) => `${g}＝${GUA_NAME[g]}`).join("、")}です。
          </p>
          <ul
            data-testid="fengshui-examples"
            className="mt-3 max-w-[70ch] list-disc space-y-1 pl-5 text-xs leading-relaxed text-ink"
          >
            {EXAMPLES.map(({ year, sex }) => (
              <li key={`${year}-${sex}`}>{exampleLine(year, sex)}</li>
            ))}
          </ul>
        </section>

        <section
          aria-labelledby="fengshui-year-table-heading"
          className="mt-6 wg-card p-5"
        >
          <h2 id="fengshui-year-table-heading" className="text-sm font-bold">
            生まれ年・男女別の本命卦早見表（1900〜2050年）
          </h2>
          <p className="mt-2 max-w-[70ch] text-xs leading-relaxed text-ink-muted">
            立春より前に生まれた方は、表の前年の行を見ます。立春当日は時刻で年が切り替わるため、上の自動計算で生まれ時刻を確認してください。表は個別計算と同じ式から生成しています。
          </p>
          <div className="mt-3 max-h-[36rem] overflow-auto rounded-xl border border-theme-border">
            <table
              data-testid="honmei-gua-year-table"
              className="w-full table-fixed border-collapse text-left text-xs"
            >
              <caption className="sr-only">
                1900年から2050年までの男女別本命卦
              </caption>
              <thead className="sticky top-0 z-10 bg-theme-surface shadow-sm">
                <tr className="border-b border-theme-border">
                  <th scope="col" className="px-1.5 py-2 sm:px-3">
                    生まれ年
                  </th>
                  <th scope="col" className="px-1.5 py-2 sm:px-3">
                    男性
                  </th>
                  <th scope="col" className="px-1.5 py-2 sm:px-3">
                    女性
                  </th>
                </tr>
              </thead>
              <tbody>
                {HONMEI_GUA_YEAR_ROWS.map((row) => (
                  <tr
                    key={row.year}
                    className="border-b border-theme-border odd:bg-theme-subtle/40"
                  >
                    <th
                      scope="row"
                      className="whitespace-nowrap px-1.5 py-2 font-semibold sm:px-3"
                    >
                      {row.year}年
                    </th>
                    <td className="whitespace-nowrap px-1.5 py-2 sm:px-3">
                      {GUA_NAME[row.male]}命（{groupOf(row.male)}）
                    </td>
                    <td className="whitespace-nowrap px-1.5 py-2 sm:px-3">
                      {GUA_NAME[row.female]}命（{groupOf(row.female)}）
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section
          aria-labelledby="fengshui-table-heading"
          className="mt-6 wg-card p-5"
        >
          <h2 id="fengshui-table-heading" className="text-sm font-bold">
            本命卦ごとの吉方位の表
          </h2>
          <p className="mt-2 max-w-[70ch] text-xs leading-relaxed text-ink">
            吉は生気・天医・延年・伏位の4つ、凶は絶命・五鬼・六殺・禍害の4つです。東四命の卦は吉方位が同じ4方位、西四命の卦も同じ4方位になります。
          </p>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[720px] border-collapse text-left text-xs">
              <caption className="sr-only">
                本命卦ごとの八宅の吉方位と凶方位
              </caption>
              <thead>
                <tr className="border-b">
                  <th scope="col" className="p-2">
                    本命卦
                  </th>
                  {AUSPICIOUS.map((y) => (
                    <th key={y} scope="col" className="p-2">
                      {y}（吉）
                    </th>
                  ))}
                  <th scope="col" className="p-2">
                    凶（絶命・五鬼・六殺・禍害）
                  </th>
                </tr>
              </thead>
              <tbody>
                {GUAS.map((gua) => (
                  <tr
                    key={gua}
                    className="border-b border-theme-border align-top"
                  >
                    <th scope="row" className="p-2 whitespace-nowrap">
                      {GUA_NAME[gua]}（{groupOf(gua)}）
                    </th>
                    {AUSPICIOUS.map((y) => (
                      <td key={y} className="p-2">
                        {directionOf(gua, y)}
                      </td>
                    ))}
                    <td className="p-2">
                      {INAUSPICIOUS.map((y) => directionOf(gua, y)).join("・")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <ActiveProfileBadge purpose="本命卦" className="mt-6" />

        <section id="fengshui-lookup" className="mt-6 scroll-mt-6">
          <FengShuiLookup />
        </section>

        <section className="mt-8 wg-card p-5">
          <h2 className="text-sm font-bold">八宅風水のよくある問い</h2>
          {FAQ.map(({ question, answer }) => (
            <div key={question} className="mt-4">
              <h3 className="text-sm font-bold">{question}</h3>
              <p className="mt-2 max-w-[70ch] text-xs leading-relaxed text-ink">
                {answer}
              </p>
            </div>
          ))}
        </section>

        <RelocationStepNavigator year={currentYearInJapan()} />

        {/*
          両方を並べたときの読み方。足し算をしない理由をここに書く。
          頁を分けたぶん、分けた意味を書かないと「どちらが正しいのか」
          という問いだけが残る。
        */}
        <section className="mt-10 wg-card p-5">
          <h2 className="text-sm font-bold">九星気学の結果と食い違うとき</h2>
          <p className="mt-3 max-w-[70ch] text-xs leading-relaxed text-slate-600 dark:text-ink-muted">
            {"八宅は九星気学とは"}
            <b>別の流派</b>
            {
              "です。当サイトの判定（段階評価）は九星気学で行っていて、八宅は既定では使っていません。"
            }
          </p>
          <p className="mt-2 max-w-[70ch] text-xs leading-relaxed text-ink">
            {
              "方位の良し悪しは流派によって違います。両方が吉の方位もあれば、片方だけの方位もあります。当サイトは"
            }
            <b>点にして合計しません</b>
            {
              "。足すと、どちらの流派の答えでもない数字ができるためです。両方をそのまま出すので、どちらを重く見るかは読む人が決めてください。"
            }
          </p>
          <p className="mt-2 max-w-[70ch] text-xs leading-relaxed text-slate-500 dark:text-ink-muted">
            {
              "八宅は「住まいの向き」と「その人の本命卦」の組み合わせを見る考え方で、引越しの方位を測る九星気学とは、そもそも見ている対象が違います。同じ 8 方位に同じ名前が並ぶので同種に見えますが、由来は別です。"
            }
          </p>
        </section>

        <div className="mt-8">
          <AdBanner />
        </div>

        <section className="mt-10 wg-card p-5">
          <h2 className="text-sm font-bold">九星気学の側も見る</h2>
          <ul className="mt-3 space-y-2 text-xs">
            <li>
              <Link
                href="/houi"
                className="font-semibold text-theme-link underline"
              >
                本命星と吉方位の早見表
              </Link>
              <span className="ml-1 text-slate-600 dark:text-ink-muted">
                生まれ年から本命星を引き、その年の吉方位・五黄殺・暗剣殺・歳破・本命殺を見ます。
              </span>
            </li>
            <li>
              <Link
                href={`/houi/${currentYearInJapan()}`}
                className="font-semibold text-theme-link underline"
              >
                {currentYearInJapan()}年の吉方位・凶方位（本命星別）
              </Link>
              <span className="ml-1 text-slate-600 dark:text-ink-muted">
                9つの本命星の吉方位と、引越しに向く月を一覧で比べます。
              </span>
            </li>
            <li>
              <Link
                href="/houi/area"
                className="font-semibold text-theme-link underline"
              >
                吉方位にある街を調べる
              </Link>
              <span className="ml-1 text-slate-600 dark:text-ink-muted">
                いま住んでいる市区町村から見て、どの方位にどの街があるかを引きます。
              </span>
            </li>
            <li>
              <Link
                href="/relocation/arbitrage"
                className="font-semibold text-theme-link underline"
              >
                {coreRouteLabel("/relocation/arbitrage")}
              </Link>
              <span className="ml-1 text-slate-600 dark:text-ink-muted">
                出発地と目的地を入れて、その移動の方位と街の家賃水準を確かめます。
              </span>
            </li>
          </ul>
        </section>

        <ContentDisclaimer tradition="八宅風水" />
      </div>
    </div>
  );
}
